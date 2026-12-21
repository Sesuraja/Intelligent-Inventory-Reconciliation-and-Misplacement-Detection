from datetime import datetime, timezone, timedelta
from typing import Dict, Any, List
from collections import defaultdict
import statistics
from sqlalchemy.orm import Session
from sqlalchemy import or_

from app.models.inventory import Inventory, InventoryMovement
from app.models.product import Product
from app.models.rfid_event import RFIDEvent
from app.models.reader import Antenna
from app.ai.destination_inference import DestinationInferenceEngine


class SearchIntelligenceEngine:
    """
    Core AI #13: Inventory Search Intelligence.
    Given a search query (EPC, SKU, or product name), dynamically ranks possible
    warehouse locations using historical RFID reads, RSSI signal strength,
    movement history, and spatial shelf proximity.
    """

    version = "search-intel-v1.0"

    @classmethod
    def search_item_locations(cls, db: Session, query: str, limit: int = 10) -> Dict[str, Any]:
        q = (query or "").strip()
        if not q:
            return {"query": q, "results": [], "model_version": cls.version}

        pattern = f"%{q}%"
        matched_items = (
            db.query(Inventory)
            .join(Product, Inventory.product_id == Product.id)
            .filter(
                or_(
                    Inventory.epc.ilike(pattern),
                    Product.sku.ilike(pattern),
                    Product.name.ilike(pattern),
                )
            )
            .limit(limit)
            .all()
        )

        ant_shelf_map = {
            a.id: (a.shelf.shelf_code if a.shelf else None)
            for a in db.query(Antenna).all()
        }
        recent_cutoff = datetime.now(timezone.utc) - timedelta(hours=48)

        results: List[Dict[str, Any]] = []
        for item in matched_items:
            expected_code = item.expected_shelf.shelf_code if item.expected_shelf else "UNKNOWN"
            observed_code = item.observed_shelf.shelf_code if item.observed_shelf else None

            # Gather live RFID events for this EPC
            events = (
                db.query(RFIDEvent)
                .filter(RFIDEvent.epc == item.epc, RFIDEvent.observed_at >= recent_cutoff, RFIDEvent.valid == True)
                .order_by(RFIDEvent.observed_at.desc())
                .limit(100)
                .all()
            )
            if not events:
                events = (
                    db.query(RFIDEvent)
                    .filter(RFIDEvent.epc == item.epc, RFIDEvent.valid == True)
                    .order_by(RFIDEvent.observed_at.desc())
                    .limit(50)
                    .all()
                )

            shelf_rssi: Dict[str, List[float]] = defaultdict(list)
            for ev in events:
                sc = ant_shelf_map.get(ev.antenna_id)
                if sc:
                    shelf_rssi[sc].append(ev.rssi_dbm)

            recent_detections = {
                sc: round(statistics.median(rssis), 1)
                for sc, rssis in shelf_rssi.items()
            }

            # Include observed_shelf if present and not already in recent_detections
            if observed_code and observed_code != "UNKNOWN" and observed_code not in recent_detections:
                recent_detections[observed_code] = -52.0

            # Gather neighbor/recent movement shelves
            movements = (
                db.query(InventoryMovement)
                .filter(InventoryMovement.epc == item.epc)
                .order_by(InventoryMovement.timestamp.desc())
                .limit(5)
                .all()
            )
            neighbor_shelves: List[str] = []
            for mv in movements:
                if mv.to_shelf:
                    neighbor_shelves.append(mv.to_shelf.shelf_code)

            dest = DestinationInferenceEngine.infer_destination(
                epc=item.epc,
                expected_shelf=expected_code,
                recent_antenna_detections=recent_detections or None,
                neighbor_epc_shelves=neighbor_shelves or None,
            )

            candidates = dest.get("candidate_locations", [])
            # If item is IN_PLACE and observed at expected_shelf, include expected_shelf at top if not present
            if item.status == "IN_PLACE" and expected_code != "UNKNOWN":
                if not any(c["shelf_code"] == expected_code for c in candidates):
                    candidates = [{"shelf_code": expected_code, "probability": round(item.confidence or 0.92, 3)}] + candidates[:2]

            formatted_candidates = []
            for c in candidates[:3]:
                sc = c["shelf_code"]
                prob = float(c.get("probability", 0.0))
                formatted_candidates.append({
                    "shelf_code": sc,
                    "probability": round(prob, 3),
                    "confidence_pct": round(prob * 100.0, 1),
                    "median_rssi": recent_detections.get(sc),
                    "read_count": len(shelf_rssi.get(sc, [])),
                })

            has_rf_evidence = bool(recent_detections or neighbor_shelves or observed_code)
            results.append({
                "epc": item.epc,
                "sku": item.product.sku if item.product else None,
                "product_name": item.product.name if item.product else None,
                "status": item.status,
                "expected_shelf": expected_code,
                "observed_shelf": observed_code,
                "last_observed_at": item.last_observed_at.isoformat() if item.last_observed_at else None,
                "evidence_status": "SUFFICIENT_EVIDENCE" if has_rf_evidence else "INSUFFICIENT_EVIDENCE",
                "note": None if has_rf_evidence else "No recent RF reads available — suggest manual rescan.",
                "candidate_locations": formatted_candidates,
            })

        return {
            "query": q,
            "total_matches": len(results),
            "results": results,
            "model_version": cls.version,
        }
