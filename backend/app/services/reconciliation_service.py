from sqlalchemy.orm import Session
from datetime import datetime, timezone, timedelta
from typing import Dict, Any, List, Optional
import json

from app.models.inventory import Inventory, InventoryMovement, ReconciliationHistory
from app.models.location import Shelf
from app.models.rfid_tag import RFIDTag
from app.models.product import Product
from app.models.discrepancy import Discrepancy, LocationPrediction
from app.models.ai_model import AIPrediction
from app.models.reader import Reader, Antenna
from app.models.rfid_event import RFIDEvent
from app.models.wms import WMSInventory
from app.models.handheld import GroundTruthVerification
from app.ai.feature_engineering import FeatureEngine
from app.ai.location_inference import location_engine
from app.ai.read_reliability import read_reliability_model
from app.ai.root_cause import root_cause_model
from app.rfid.operating_mode import mode_manager, OperatingMode
from app.realtime.websocket_manager import ws_manager

def _ensure_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt

class ReconciliationService:
    """
    Inventory Reconciliation and Discrepancy Engine.
    Coordinates physical RFID observations, expected WMS locations,
    and AI models to identify and explain discrepancies.
    """

    @staticmethod
    def record_snapshot(
        db: Session,
        epc: str,
        box_id: Optional[str],
        sku: Optional[str],
        product_name: Optional[str],
        expected_shelf: str,
        observed_shelf: Optional[str],
        status: str,
        confidence: float,
        source_action: str = "RECONCILE",
        force: bool = False,
    ) -> None:
        """
        Records a real-time reconciliation snapshot and enforces a 7-day rolling retention window.
        Avoids duplicate consecutive steady-state rows within 1 hour unless forced or state changed.
        """
        now = datetime.now(timezone.utc)
        cutoff = now - timedelta(days=7)
        db.query(ReconciliationHistory).filter(ReconciliationHistory.recorded_at < cutoff).delete(
            synchronize_session=False
        )

        if not force:
            latest = (
                db.query(ReconciliationHistory)
                .filter(ReconciliationHistory.epc == epc)
                .order_by(ReconciliationHistory.recorded_at.desc())
                .first()
            )
            if latest:
                latest_ts = _ensure_utc(latest.recorded_at)
                same_state = (
                    latest.status == status
                    and latest.expected_shelf == expected_shelf
                    and latest.observed_shelf == observed_shelf
                    and latest.sku == sku
                )
                if same_state and latest_ts and (now - latest_ts) < timedelta(hours=1):
                    return

        db.add(
            ReconciliationHistory(
                epc=epc,
                box_id=box_id,
                sku=sku,
                product_name=product_name,
                expected_shelf=expected_shelf,
                observed_shelf=observed_shelf,
                status=status,
                confidence=float(confidence or 0.0),
                source_action=source_action,
                recorded_at=now,
            )
        )

    @classmethod
    async def reconcile_all(cls, db: Session, recent_events: List[Dict[str, Any]] = None) -> Dict[str, Any]:
        """
        Runs comprehensive reconciliation cycle across all registered inventory.
        """
        now = datetime.now(timezone.utc)
        
        # 1. Fetch readers & antennas mapping
        from app.models.reader import AntennaCalibration
        antennas = db.query(Antenna).all()
        port_shelf_map = {}
        antenna_id_map = {}
        ant_health = {}
        for ant in antennas:
            port_shelf_map[ant.port_number] = ant.shelf.shelf_code if ant.shelf else None
            antenna_id_map[ant.port_number] = ant.id
            ant_health[ant.port_number] = ant.is_active

        calibs = db.query(AntennaCalibration).all()
        ant_calibs = {}
        for c in calibs:
            if c.antenna:
                ant_calibs[c.antenna.port_number] = {
                    "median_rssi_baseline": c.median_rssi_baseline,
                    "noise_floor_dbm": c.noise_floor_dbm,
                    "cross_read_leakage_dbm": c.cross_read_leakage_dbm
                }

        reader = db.query(Reader).first()
        reader_online = (reader.status == "ONLINE") if reader else True

        # Shelf code to Shelf ID map
        shelves = db.query(Shelf).all()
        shelf_code_to_id = {s.shelf_code: s.id for s in shelves}
        shelf_id_to_code = {s.id: s.shelf_code for s in shelves}
        default_shelf_code = shelves[0].shelf_code if shelves else "UNKNOWN"

        # 2. Fetch all inventory records
        inventory_items = db.query(Inventory).all()
        
        reconciliation_results = []
        new_exceptions_count = 0

        # Organize events by EPC and port (if recent_events not passed, query last 30s from DB)
        epc_events: Dict[str, List[Dict[str, Any]]] = {}
        if recent_events is None:
            ant_id_to_port = {ant.id: ant.port_number for ant in antennas}
            cutoff_30s = now - timedelta(seconds=30)
            db_evts = db.query(RFIDEvent).filter(RFIDEvent.observed_at >= cutoff_30s).all()
            recent_events = [
                {
                    "epc": ev.epc,
                    "antenna_id": ev.antenna_id,
                    "antenna_port": ant_id_to_port.get(ev.antenna_id, ev.antenna_id),
                    "rssi_dbm": ev.rssi_dbm,
                    "observed_at": ev.observed_at,
                    "raw_payload": ev.raw_payload or {},
                }
                for ev in db_evts
            ]
        if recent_events:
            for evt in recent_events:
                e = evt.get("epc")
                if e not in epc_events:
                    epc_events[e] = []
                epc_events[e].append(evt)

        for item in inventory_items:
            epc = item.epc
            expected_shelf = item.expected_shelf.shelf_code if item.expected_shelf else default_shelf_code
            pkg_class = item.tag.packaging_class if item.tag else "CARDBOARD"

            # Authoritative expected location from WMS Sandbox if present
            wms_inv = db.query(WMSInventory).filter(WMSInventory.epc == epc).first()
            if wms_inv and wms_inv.expected_shelf:
                expected_shelf = wms_inv.expected_shelf.shelf_code
                if item.expected_location_id != wms_inv.expected_shelf_id:
                    item.expected_location_id = wms_inv.expected_shelf_id
            
            # Check recent movement authorization
            recent_mov = db.query(InventoryMovement).filter(
                InventoryMovement.epc == epc
            ).order_by(InventoryMovement.timestamp.desc()).first()

            unauthorized_move = False
            if recent_mov and recent_mov.authorized == 0:
                unauthorized_move = True

            # Check physical ground-truth verification (Rule 6: Ground truth overrides fixed prediction)
            recent_gt = db.query(GroundTruthVerification).filter(
                GroundTruthVerification.epc == epc
            ).order_by(GroundTruthVerification.timestamp.desc()).first()

            evts = epc_events.get(epc, [])
            
            # Multi-antenna stats aggregation (dynamic across all configured & observed ports)
            ant_stats: Dict[int, Dict[str, Any]] = {}
            active_ports = sorted(
                set(port_shelf_map.keys())
                | {
                    int(e.get("antenna_port") or e.get("antenna_id"))
                    for e in evts
                    if (e.get("antenna_port") or e.get("antenna_id")) is not None
                }
            )
            for port in active_ports:
                port_evts = [e for e in evts if (e.get("antenna_port") == port or e.get("antenna_id") == port)]
                if port_evts:
                    rssis = [e.get("rssi_dbm", -70.0) for e in port_evts]
                    total_port_reads = sum(
                        int(e.get("count") or (e.get("raw_payload") or {}).get("count") or 1)
                        for e in port_evts
                    )
                    import numpy as np
                    ant_stats[port] = {
                        "read_count": total_port_reads,
                        "median_rssi": float(np.median(rssis))
                    }

            # Run Location Inference
            loc_result = location_engine.infer_location(
                epc=epc,
                expected_shelf=expected_shelf,
                antenna_stats=ant_stats,
                port_shelf_map=port_shelf_map,
                antenna_calibrations=ant_calibs,
                antenna_health=ant_health
            )

            # Run Feature extraction for Read-Reliability
            feat = FeatureEngine.extract_epc_features(
                epc=epc,
                expected_shelf_code=expected_shelf,
                events=evts,
                reader_online=reader_online,
                recent_movement_authorized=not unauthorized_move if recent_mov else None,
                packaging_class=pkg_class
            )

            predicted_state = loc_result["predicted_state"]
            pred_shelf_code = loc_result["predicted_location"]
            confidence = loc_result["confidence"]

            # In live HTTP Gateway PHYSICAL mode, each poll may return 1-3 reads per EPC.
            # Enforce ConfidenceGap and sustained evidence before declaring MISPLACED;
            # never turn an ambiguous/close-score read into MISPLACED.
            if (
                ant_stats
                and predicted_state == "uncertain_verify"
                and getattr(mode_manager, "current_mode", None) == OperatingMode.PHYSICAL
                and loc_result.get("candidate_locations")
            ):
                candidates = loc_result["candidate_locations"]
                top_cand = candidates[0]
                top_shelf_cand = top_cand.get("shelf_code")
                top_prob_cand = float(top_cand.get("probability", confidence or 0.0))
                top_reads_cand = int(top_cand.get("read_count") or 0)
                top_rssi_cand = float(top_cand.get("median_rssi") or -99.0)
                conf_gap = float(loc_result.get("confidence_gap", 0.0))
                has_cross_read = bool(loc_result.get("cross_reading_detected"))
                prob_gap = (
                    top_prob_cand - float(candidates[1].get("probability", 0.0))
                    if len(candidates) > 1
                    else top_prob_cand
                )

                if len(candidates) > 1 and (conf_gap < 0.18 or prob_gap < 0.25 or has_cross_read):
                    predicted_state = "AMBIGUOUS"
                    pred_shelf_code = None
                elif top_shelf_cand and top_shelf_cand in shelf_code_to_id:
                    if top_shelf_cand == expected_shelf and not has_cross_read and top_rssi_cand >= -85.0:
                        pred_shelf_code = top_shelf_cand
                        predicted_state = "IN_PLACE"
                        confidence = max(confidence, top_prob_cand)
                    elif (
                        top_shelf_cand != expected_shelf
                        and not has_cross_read
                        and conf_gap >= 0.20
                        and top_prob_cand >= 0.72
                        and top_reads_cand >= 3
                        and top_rssi_cand >= -78.0
                    ):
                        pred_shelf_code = top_shelf_cand
                        predicted_state = "MISPLACED"
                        confidence = max(confidence, top_prob_cand)

            # If no live events in the current sliding window, check staleness & read reliability:
            # - Seen within 120s with healthy reader/expected antenna -> keep recent state
            # - Stale (> 120s) or never observed -> classify as POSSIBLE_UNREAD or LIKELY_MISSING
            if not ant_stats:
                last_obs_ts = _ensure_utc(item.last_observed_at)
                age_seconds = (now - last_obs_ts).total_seconds() if last_obs_ts else 9999.0
                feat["last_seen_seconds"] = age_seconds

                expected_ports = [p for p, s in port_shelf_map.items() if s == expected_shelf]
                expected_antenna_down = bool(
                    expected_ports and ant_health and all(not ant_health.get(p, True) for p in expected_ports)
                )

                if (
                    item.observed_location_id
                    and item.expected_location_id
                    and age_seconds <= 120.0
                    and reader_online
                    and not expected_antenna_down
                ):
                    pred_shelf_code = shelf_id_to_code.get(item.observed_location_id)
                    if item.observed_location_id != item.expected_location_id:
                        predicted_state = "MISPLACED"
                        confidence = max(item.confidence or 0.85, 0.85)
                    else:
                        predicted_state = "IN_PLACE"
                        confidence = max(item.confidence or 0.95, 0.9)
                else:
                    reliability_result = read_reliability_model.predict_reliability(feat)
                    if expected_antenna_down or not reader_online or reliability_result["status"] == "LIKELY_UNREAD":
                        predicted_state = "POSSIBLE_UNREAD"
                    else:
                        predicted_state = "LIKELY_MISSING"
                    confidence = reliability_result["reliability_score"]
                    pred_shelf_code = None

            # Apply Ground Truth Override (Rule 6: Handheld physical ground truth overrides fixed prediction)
            gt_ts = _ensure_utc(recent_gt.timestamp) if recent_gt else None
            mov_ts = _ensure_utc(recent_mov.timestamp) if recent_mov else None
            if recent_gt and gt_ts and (now - gt_ts).total_seconds() < 7200:
                if not mov_ts or mov_ts <= gt_ts:
                    if recent_gt.verification_status in ("CONFIRMED_MISPLACED", "VERIFIED_IN_PLACE", "FALSE_POSITIVE"):
                        if recent_gt.verified_shelf:
                            pred_shelf_code = recent_gt.verified_shelf.shelf_code
                        predicted_state = "IN_PLACE" if pred_shelf_code == expected_shelf else "VERIFIED"
                        confidence = 1.0
                    elif recent_gt.verification_status == "CONFIRMED_MISSING":
                        predicted_state = "LIKELY_MISSING"
                        confidence = 1.0
                        pred_shelf_code = None

            # Update Inventory status
            item.status = predicted_state
            item.confidence = confidence
            item.last_reconciled_at = now
            if pred_shelf_code and pred_shelf_code in shelf_code_to_id:
                item.observed_location_id = shelf_code_to_id[pred_shelf_code]
                item.last_observed_at = now
            elif not ant_stats:
                # keep previous or null
                pass

            # Manage Discrepancy lifecycle: 1 record per EPC, updated in place
            existing_disc = db.query(Discrepancy).filter(
                Discrepancy.epc == epc
            ).order_by(Discrepancy.id.desc()).first()

            if predicted_state in ["MISPLACED", "LIKELY_MISSING", "POSSIBLE_UNREAD", "AMBIGUOUS", "uncertain_verify"]:
                # Needs active exception
                root_cause = root_cause_model.explain_discrepancy(
                    epc=epc,
                    discrepancy_type=predicted_state,
                    expected_shelf=expected_shelf,
                    observed_shelf=pred_shelf_code,
                    reader_online=reader_online,
                    unauthorized_move=unauthorized_move,
                    packaging_class=pkg_class,
                    candidate_shelves=loc_result.get("candidate_locations")
                )

                obs_shelf_id = shelf_code_to_id.get(pred_shelf_code) if pred_shelf_code else None
                norm_pred_state = "uncertain_verify"
                p_upper = predicted_state.upper()
                if p_upper in ("IN_PLACE", "PRESENT_OK"):
                    norm_pred_state = "present_ok"
                elif p_upper in ("POSSIBLE_UNREAD", "LIKELY_UNREAD"):
                    norm_pred_state = "likely_unread"
                elif p_upper in ("MISPLACED", "LIKELY_MISSING", "LIKELY_ABSENT_OR_MISPLACED"):
                    norm_pred_state = "likely_absent_or_misplaced"

                is_sim = loc_result.get("is_simulated", False) or getattr(mode_manager, "current_mode", None) and mode_manager.current_mode.value == "SIMULATION"

                valid_exp_shelf = db.query(Shelf).filter(Shelf.id == item.expected_location_id).first() if item.expected_location_id else None
                if not valid_exp_shelf:
                    valid_exp_shelf = db.query(Shelf).first()
                    if valid_exp_shelf:
                        item.expected_location_id = valid_exp_shelf.id
                        db.flush()
                exp_shelf_id = valid_exp_shelf.id if valid_exp_shelf else 1

                if not existing_disc:
                    new_disc = Discrepancy(
                        epc=epc,
                        discrepancy_type=predicted_state,
                        expected_location_id=exp_shelf_id,
                        observed_location_id=obs_shelf_id,
                        confidence=confidence,
                        root_cause=root_cause["predicted_cause"],
                        status="AI_ANALYZED",
                        predicted_state=norm_pred_state,
                        workflow_status="ai_analyzed",
                        is_simulated=is_sim,
                        validation_status="experimental",
                        verification_required=True,
                        created_at=now
                    )
                    db.add(new_disc)
                    db.flush()

                    # Attach AI Prediction explanation
                    ai_pred = AIPrediction(
                        discrepancy_id=new_disc.id,
                        model_name="Root-Cause & Location Fusion",
                        model_version="v1.2.0",
                        prediction=root_cause["predicted_cause"],
                        score=confidence,
                        evidence=root_cause["evidence"],
                        recommended_action=root_cause["recommended_action"]
                    )
                    db.add(ai_pred)
                    new_exceptions_count += 1
                else:
                    # Update existing record in place
                    existing_disc.discrepancy_type = predicted_state
                    existing_disc.observed_location_id = obs_shelf_id
                    existing_disc.confidence = confidence
                    existing_disc.root_cause = root_cause["predicted_cause"]
                    existing_disc.status = "AI_ANALYZED"
                    existing_disc.predicted_state = norm_pred_state
                    existing_disc.workflow_status = "ai_analyzed"
                    existing_disc.is_simulated = is_sim
                    existing_disc.validation_status = "experimental"
                    
                    # Update or append AI prediction
                    if existing_disc.ai_predictions:
                        pred_rec = existing_disc.ai_predictions[0]
                        pred_rec.prediction = root_cause["predicted_cause"]
                        pred_rec.score = confidence
                        pred_rec.evidence = root_cause["evidence"]
                        pred_rec.recommended_action = root_cause["recommended_action"]
                    else:
                        db.add(AIPrediction(
                            discrepancy_id=existing_disc.id,
                            model_name="Root-Cause & Location Fusion",
                            model_version="v1.2.0",
                            prediction=root_cause["predicted_cause"],
                            score=confidence,
                            evidence=root_cause["evidence"],
                            recommended_action=root_cause["recommended_action"]
                        ))

            elif predicted_state == "IN_PLACE":
                # If was open discrepancy and now legitimately IN_PLACE, mark resolved
                if existing_disc and existing_disc.status != "RESOLVED":
                    existing_disc.status = "RESOLVED"
                    existing_disc.resolved_at = now

            cls.record_snapshot(
                db=db,
                epc=epc,
                box_id=item.tag.carton_id if item.tag else None,
                sku=item.product.sku if item.product else None,
                product_name=item.product.name if item.product else None,
                expected_shelf=expected_shelf,
                observed_shelf=pred_shelf_code,
                status=predicted_state,
                confidence=confidence,
                source_action="RECONCILE",
            )

            reconciliation_results.append({
                "epc": epc,
                "status": predicted_state,
                "expected": expected_shelf,
                "observed": pred_shelf_code,
                "confidence": confidence
            })

        db.commit()

        # Invalidate dashboard summary cache so UI immediately reflects reconciled changes
        from app.services.inventory_service import InventoryService
        InventoryService.invalidate_cache()

        # Broadcast live updates to WebSockets
        await ws_manager.broadcast("inventory-updates", {
            "type": "RECONCILIATION_COMPLETED",
            "timestamp": now.isoformat(),
            "total_reconciled": len(reconciliation_results),
            "new_exceptions": new_exceptions_count
        })

        return {
            "reconciled_items": len(reconciliation_results),
            "new_exceptions": new_exceptions_count,
            "timestamp": now.isoformat()
        }

