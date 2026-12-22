from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from sqlalchemy import desc, func, or_
from sqlalchemy.orm import Session, joinedload

from app.core.rbac import user_has_permission
from app.models.user import User
from app.models.inventory import Inventory, InventoryMovement, ReconciliationHistory
from app.models.product import Product
from app.models.location import Warehouse, Zone, Shelf
from app.models.reader import Reader, Antenna, AntennaCalibration
from app.models.rfid_event import RFIDEvent
from app.models.discrepancy import Discrepancy, LocationPrediction
from app.models.ai_model import AIModel, AIPrediction
from app.models.alert import Alert
from app.models.audit import AuditLog, SystemEvent
from app.models.wms import WMSInventory, WMSOrder, WMSTransaction
from app.models.cycle_count import CountList, CountTask
from app.models.system_setting import SystemSetting
from app.models.assistant import AIActionProposal
from app.ai.demand_forecasting import demand_engine
from app.ai.discrepancy_prediction import DiscrepancyPredictionEngine
from app.ai.duplicate_detection import DuplicateDetectionEngine
from app.ai.movement_patterns import MovementPatternEngine
from app.ai.audit_scheduling import SmartAuditScheduler
from app.ai.root_cause import root_cause_model
from app.ai.read_reliability import read_reliability_model
from app.ai.rag_service import RAGService, sanitize_untrusted_text
from app.rfid.event_collector import event_collector
from app.rfid.operating_mode import mode_manager


def _clamp(val: int, lo: int, hi: int) -> int:
    return max(lo, min(hi, int(val)))


def _iso(dt: Optional[datetime]) -> Optional[str]:
    return dt.isoformat() if dt else None


def _company_filter(query, model_cls, user: Optional[User]):
    if user and getattr(user, "company_id", None) and hasattr(model_cls, "company_id"):
        return query.filter(or_(model_cls.company_id == user.company_id, model_cls.company_id.is_(None)))
    return query


def _require_perm(user: Optional[User], perm: str) -> Optional[Dict[str, Any]]:
    if not user:
        return {"error": "Authentication required", "permission": perm}
    if not user_has_permission(user, perm):
        role_name = user.role.role_name if user.role else "Unknown"
        return {
            "error": f"Access denied: '{perm}' permission required (current role: '{role_name}').",
            "permission": perm,
        }
    return None


def get_inventory_status(
    db: Session,
    user: Optional[User],
    sku: Optional[str] = None,
    epc: Optional[str] = None,
    status: Optional[str] = None,
    shelf_code: Optional[str] = None,
    limit: int = 25,
    offset: int = 0,
) -> Dict[str, Any]:
    """Retrieve live inventory records, expected/observed shelf locations, quantities, and status."""
    denied = _require_perm(user, "inventory:read")
    if denied:
        return denied

    limit = _clamp(limit, 1, 50)
    offset = max(0, int(offset))

    q = _company_filter(
        db.query(Inventory).options(
            joinedload(Inventory.product),
            joinedload(Inventory.expected_shelf),
            joinedload(Inventory.observed_shelf),
        ),
        Inventory,
        user,
    )
    if epc:
        q = q.filter(Inventory.epc.ilike(f"%{epc.strip()}%"))
    if status:
        q = q.filter(Inventory.status == status.strip().upper())
    if sku:
        q = q.join(Product, Inventory.product_id == Product.id).filter(
            or_(Product.sku.ilike(f"%{sku.strip()}%"), Product.name.ilike(f"%{sku.strip()}%"))
        )
    if shelf_code:
        sc = shelf_code.strip().upper()
        shelf_ids = [s.id for s in db.query(Shelf).filter(Shelf.shelf_code.ilike(f"%{sc}%")).all()]
        if shelf_ids:
            q = q.filter(or_(Inventory.expected_location_id.in_(shelf_ids), Inventory.observed_location_id.in_(shelf_ids)))
        else:
            return {"source_type": "Live Database", "total": 0, "items": [], "note": f"No shelf matching '{shelf_code}'."}

    total = q.count()
    rows = q.order_by(Inventory.id.asc()).offset(offset).limit(limit).all()

    status_counts = dict(
        _company_filter(db.query(Inventory.status, func.count(Inventory.id)), Inventory, user)
        .group_by(Inventory.status)
        .all()
    )

    items = [
        {
            "epc": r.epc,
            "sku": r.product.sku if r.product else None,
            "product_name": sanitize_untrusted_text(r.product.name) if r.product else None,
            "category": r.product.category if r.product else None,
            "expected_shelf": r.expected_shelf.shelf_code if r.expected_shelf else None,
            "observed_shelf": r.observed_shelf.shelf_code if r.observed_shelf else None,
            "status": r.status,
            "confidence": round(float(r.confidence or 0.0), 3),
            "last_observed_at": _iso(r.last_observed_at),
            "last_reconciled_at": _iso(r.last_reconciled_at),
        }
        for r in rows
    ]

    wms_stock = _company_filter(db.query(WMSInventory).options(joinedload(WMSInventory.product)), WMSInventory, user).limit(20).all()
    wms_summary = [
        {
            "sku": w.product.sku if w.product else None,
            "product_name": sanitize_untrusted_text(w.product.name) if w.product else None,
            "expected_qty": w.expected_qty,
            "available_qty": w.available_qty,
            "allocated_qty": w.allocated_qty,
            "updated_at": _iso(w.updated_at),
        }
        for w in wms_stock
    ]

    return {
        "source_type": "Live Database",
        "total_matching": total,
        "limit": limit,
        "offset": offset,
        "status_breakdown": status_counts,
        "items": items,
        "wms_stock_summary": wms_summary,
    }


def get_misplaced_items(
    db: Session,
    user: Optional[User],
    limit: int = 25,
    offset: int = 0,
) -> Dict[str, Any]:
    """Retrieve all items currently flagged as MISPLACED with expected vs. observed shelves and confidence."""
    denied = _require_perm(user, "inventory:read")
    if denied:
        return denied

    limit = _clamp(limit, 1, 50)
    offset = max(0, int(offset))

    q = _company_filter(
        db.query(Inventory)
        .options(
            joinedload(Inventory.product),
            joinedload(Inventory.expected_shelf),
            joinedload(Inventory.observed_shelf),
        )
        .filter(Inventory.status == "MISPLACED"),
        Inventory,
        user,
    )
    total = q.count()
    rows = q.order_by(desc(Inventory.last_observed_at)).offset(offset).limit(limit).all()

    return {
        "source_type": "Live Database",
        "total_misplaced": total,
        "limit": limit,
        "offset": offset,
        "items": [
            {
                "epc": r.epc,
                "sku": r.product.sku if r.product else None,
                "product_name": sanitize_untrusted_text(r.product.name) if r.product else None,
                "expected_shelf": r.expected_shelf.shelf_code if r.expected_shelf else None,
                "observed_shelf": r.observed_shelf.shelf_code if r.observed_shelf else None,
                "confidence": round(float(r.confidence or 0.0), 3),
                "last_observed_at": _iso(r.last_observed_at),
            }
            for r in rows
        ],
    }


def get_inventory_discrepancies(
    db: Session,
    user: Optional[User],
    status: Optional[str] = None,
    discrepancy_type: Optional[str] = None,
    limit: int = 25,
    offset: int = 0,
) -> Dict[str, Any]:
    """Retrieve inventory discrepancies (misplaced, likely missing, possible unread, ambiguous) with root causes."""
    denied = _require_perm(user, "verification:read")
    if denied:
        return denied

    limit = _clamp(limit, 1, 50)
    offset = max(0, int(offset))

    q = _company_filter(
        db.query(Discrepancy).options(
            joinedload(Discrepancy.expected_shelf),
            joinedload(Discrepancy.observed_shelf),
        ),
        Discrepancy,
        user,
    )
    if status:
        q = q.filter(Discrepancy.status == status.strip().upper())
    if discrepancy_type:
        q = q.filter(Discrepancy.discrepancy_type == discrepancy_type.strip().upper())

    total = q.count()
    rows = q.order_by(desc(Discrepancy.created_at)).offset(offset).limit(limit).all()

    return {
        "source_type": "Live Database",
        "total": total,
        "limit": limit,
        "offset": offset,
        "discrepancies": [
            {
                "id": d.id,
                "epc": d.epc,
                "discrepancy_type": d.discrepancy_type,
                "expected_shelf": d.expected_shelf.shelf_code if d.expected_shelf else None,
                "observed_shelf": d.observed_shelf.shelf_code if d.observed_shelf else None,
                "confidence": round(float(d.confidence or 0.0), 3),
                "root_cause": sanitize_untrusted_text(d.root_cause or ""),
                "status": d.status,
                "workflow_status": d.workflow_status,
                "predicted_state": d.predicted_state,
                "created_at": _iso(d.created_at),
                "resolved_at": _iso(d.resolved_at),
            }
            for d in rows
        ],
    }


def get_rfid_read_history(
    db: Session,
    user: Optional[User],
    epc: Optional[str] = None,
    reader_id: Optional[str] = None,
    hours: int = 24,
    limit: int = 30,
    offset: int = 0,
) -> Dict[str, Any]:
    """Retrieve recent RFID read events with RSSI, antenna port, shelf mapping, and read statistics."""
    denied = _require_perm(user, "scanning:read")
    if denied:
        return denied

    hours = _clamp(hours, 1, 720)
    limit = _clamp(limit, 1, 50)
    offset = max(0, int(offset))
    cutoff = datetime.now(timezone.utc) - timedelta(hours=hours)

    q = db.query(RFIDEvent).options(joinedload(RFIDEvent.antenna).joinedload(Antenna.shelf)).filter(
        RFIDEvent.observed_at >= cutoff
    )
    if epc:
        q = q.filter(RFIDEvent.epc.ilike(f"%{epc.strip()}%"))
    if reader_id:
        q = q.filter(RFIDEvent.reader_id.ilike(f"%{reader_id.strip()}%"))

    total = q.count()
    events = q.order_by(desc(RFIDEvent.observed_at)).offset(offset).limit(limit).all()

    rssi_vals = [float(e.rssi_dbm) for e in events if e.rssi_dbm is not None]
    invalid_count = sum(1 for e in events if not e.valid)

    return {
        "source_type": "Live Database",
        "window_hours": hours,
        "total_events": total,
        "returned": len(events),
        "avg_rssi_dbm": round(sum(rssi_vals) / len(rssi_vals), 2) if rssi_vals else None,
        "min_rssi_dbm": min(rssi_vals) if rssi_vals else None,
        "max_rssi_dbm": max(rssi_vals) if rssi_vals else None,
        "invalid_reads_in_page": invalid_count,
        "events": [
            {
                "event_id": e.event_id,
                "epc": e.epc,
                "reader_id": e.reader_id,
                "antenna_code": e.antenna.antenna_code if e.antenna else None,
                "port_number": e.antenna.port_number if e.antenna else None,
                "shelf_code": e.antenna.shelf.shelf_code if (e.antenna and e.antenna.shelf) else None,
                "rssi_dbm": e.rssi_dbm,
                "frequency": e.frequency,
                "valid": e.valid,
                "source": e.source,
                "observed_at": _iso(e.observed_at),
            }
            for e in events
        ],
    }


def get_ble_telemetry(
    db: Session,
    user: Optional[User],
    device_id: Optional[str] = None,
    limit: int = 25,
) -> Dict[str, Any]:
    """
    Check for BLE beacon telemetry, battery, or environmental sensor readings in the software.
    Returns actual records if available, or explicitly reports that no BLE beacon stream is connected.
    """
    denied = _require_perm(user, "scanning:read")
    if denied:
        return denied

    # Check if any RFIDEvent raw_payload or SystemEvent mentions BLE telemetry
    ble_events = (
        db.query(SystemEvent)
        .filter(or_(SystemEvent.source.ilike("%BLE%"), SystemEvent.message.ilike("%BLE%")))
        .order_by(desc(SystemEvent.timestamp))
        .limit(_clamp(limit, 1, 50))
        .all()
    )
    if ble_events:
        return {
            "source_type": "Live Database",
            "ble_connected": True,
            "events": [
                {
                    "id": e.id,
                    "source": e.source,
                    "event_type": e.event_type,
                    "message": sanitize_untrusted_text(e.message),
                    "details": e.details,
                    "timestamp": _iso(e.timestamp),
                }
                for e in ble_events
            ],
        }

    return {
        "source_type": "Live Database",
        "ble_connected": False,
        "device_filter": device_id,
        "message": (
            "No BLE beacon telemetry table or active BLE sensor stream is configured in this deployment. "
            "This software currently collects UHF RFID reader/antenna telemetry (LLRP / HTTP Gateway)."
        ),
        "events": [],
    }


def get_gateway_status(db: Session, user: Optional[User]) -> Dict[str, Any]:
    """Retrieve live UHF RFID gateway configuration, collector status, and recent gateway events."""
    denied = _require_perm(user, "scanning:read")
    if denied:
        return denied

    branding = db.query(SystemSetting).filter(SystemSetting.category == "branding").order_by(desc(SystemSetting.updated_at)).first()
    val = branding.value if (branding and isinstance(branding.value, dict)) else {}

    collector_stats = {
        "operating_mode": mode_manager.get_status(),
        "is_running": getattr(event_collector, "is_running", False),
        "total_collected": getattr(event_collector, "total_collected", 0),
        "last_error": getattr(event_collector, "last_error", None),
    }

    gw_events = (
        db.query(SystemEvent)
        .filter(or_(SystemEvent.source.ilike("%GATEWAY%"), SystemEvent.source.ilike("%COLLECTOR%"), SystemEvent.source.ilike("%READER%")))
        .order_by(desc(SystemEvent.timestamp))
        .limit(15)
        .all()
    )

    return {
        "source_type": "Live Database",
        "configured_gateway_host": val.get("gateway_host") or None,
        "latest_endpoint": val.get("gateway_latest_endpoint") or None,
        "history_endpoint": val.get("gateway_history_endpoint") or None,
        "collector": collector_stats,
        "recent_gateway_events": [
            {
                "source": e.source,
                "event_type": e.event_type,
                "message": sanitize_untrusted_text(e.message),
                "timestamp": _iso(e.timestamp),
            }
            for e in gw_events
        ],
    }


def get_reader_performance(
    db: Session,
    user: Optional[User],
    reader_code: Optional[str] = None,
) -> Dict[str, Any]:
    """Retrieve RFID reader health, antenna configurations, calibration baselines, and read counts."""
    denied = _require_perm(user, "scanning:read")
    if denied:
        return denied

    q = _company_filter(
        db.query(Reader).options(
            joinedload(Reader.antennas).joinedload(Antenna.shelf),
            joinedload(Reader.antennas).joinedload(Antenna.calibrations),
        ),
        Reader,
        user,
    )
    if reader_code:
        q = q.filter(Reader.reader_code.ilike(f"%{reader_code.strip()}%"))

    readers = q.all()
    cutoff_24h = datetime.now(timezone.utc) - timedelta(hours=24)

    result = []
    for r in readers:
        ant_list = []
        for a in r.antennas:
            read_cnt = (
                db.query(func.count(RFIDEvent.id))
                .filter(RFIDEvent.antenna_id == a.id, RFIDEvent.observed_at >= cutoff_24h)
                .scalar()
                or 0
            )
            avg_rssi = (
                db.query(func.avg(RFIDEvent.rssi_dbm))
                .filter(RFIDEvent.antenna_id == a.id, RFIDEvent.observed_at >= cutoff_24h)
                .scalar()
            )
            latest_cal = sorted(a.calibrations, key=lambda c: c.calibration_date or datetime.min, reverse=True)[0] if a.calibrations else None
            ant_list.append(
                {
                    "antenna_code": a.antenna_code,
                    "port_number": a.port_number,
                    "shelf_code": a.shelf.shelf_code if a.shelf else None,
                    "is_active": a.is_active,
                    "tx_power_dbm": a.tx_power_dbm,
                    "reads_24h": int(read_cnt),
                    "avg_rssi_24h": round(float(avg_rssi), 2) if avg_rssi is not None else None,
                    "noise_floor_dbm": latest_cal.noise_floor_dbm if latest_cal else None,
                    "cross_read_leakage_dbm": latest_cal.cross_read_leakage_dbm if latest_cal else None,
                }
            )
        result.append(
            {
                "reader_code": r.reader_code,
                "name": sanitize_untrusted_text(r.name or ""),
                "model": r.model,
                "protocol": r.protocol,
                "status": r.status,
                "last_heartbeat": _iso(r.last_heartbeat),
                "antennas": ant_list,
            }
        )

    return {"source_type": "Live Database", "total_readers": len(result), "readers": result}


def get_warehouse_alerts(
    db: Session,
    user: Optional[User],
    status: Optional[str] = "active",
    severity: Optional[str] = None,
    limit: int = 25,
) -> Dict[str, Any]:
    """Retrieve operational warehouse alerts."""
    denied = _require_perm(user, "inventory:read")
    if denied:
        return denied

    q = db.query(Alert)
    if status:
        q = q.filter(Alert.status == status.strip().lower())
    if severity:
        q = q.filter(Alert.severity == severity.strip().lower())

    rows = q.order_by(desc(Alert.created_at)).limit(_clamp(limit, 1, 50)).all()
    return {
        "source_type": "Live Database",
        "count": len(rows),
        "alerts": [
            {
                "id": a.id,
                "alert_type": a.alert_type,
                "severity": a.severity,
                "title": sanitize_untrusted_text(a.title),
                "description": sanitize_untrusted_text(a.description),
                "source": a.source,
                "status": a.status,
                "created_at": _iso(a.created_at),
            }
            for a in rows
        ],
    }


def get_item_movement_history(
    db: Session,
    user: Optional[User],
    epc: Optional[str] = None,
    limit: int = 25,
    offset: int = 0,
) -> Dict[str, Any]:
    """Retrieve item movement records, WMS transactions, and reconciliation history."""
    denied = _require_perm(user, "inventory:read")
    if denied:
        return denied

    limit = _clamp(limit, 1, 50)
    offset = max(0, int(offset))

    mq = db.query(InventoryMovement).options(
        joinedload(InventoryMovement.from_shelf),
        joinedload(InventoryMovement.to_shelf),
    )
    if epc:
        mq = mq.filter(InventoryMovement.epc.ilike(f"%{epc.strip()}%"))

    movements = mq.order_by(desc(InventoryMovement.timestamp)).offset(offset).limit(limit).all()

    rq = db.query(ReconciliationHistory)
    if epc:
        rq = rq.filter(ReconciliationHistory.epc.ilike(f"%{epc.strip()}%"))
    rec_hist = rq.order_by(desc(ReconciliationHistory.recorded_at)).limit(15).all()

    return {
        "source_type": "Live Database",
        "movements": [
            {
                "epc": m.epc,
                "from_shelf": m.from_shelf.shelf_code if m.from_shelf else None,
                "to_shelf": m.to_shelf.shelf_code if m.to_shelf else None,
                "movement_type": m.movement_type,
                "authorized": bool(m.authorized),
                "authorized_by": m.authorized_by,
                "notes": sanitize_untrusted_text(m.notes or ""),
                "timestamp": _iso(m.timestamp),
            }
            for m in movements
        ],
        "reconciliation_history": [
            {
                "epc": h.epc,
                "sku": h.sku,
                "expected_shelf": h.expected_shelf,
                "observed_shelf": h.observed_shelf,
                "status": h.status,
                "confidence": round(float(h.confidence or 0.0), 3),
                "source_action": h.source_action,
                "recorded_at": _iso(h.recorded_at),
            }
            for h in rec_hist
        ],
    }


def get_demand_forecast(
    db: Session,
    user: Optional[User],
    sku: Optional[str] = None,
) -> Dict[str, Any]:
    """Run or retrieve SKU demand forecasting and stockout risk scores."""
    denied = _require_perm(user, "inventory:read")
    if denied:
        return denied

    q = _company_filter(db.query(Product), Product, user)
    if sku:
        q = q.filter(or_(Product.sku.ilike(f"%{sku.strip()}%"), Product.name.ilike(f"%{sku.strip()}%")))
    products = q.limit(10).all()

    forecasts = []
    for p in products:
        inv_cnt = db.query(Inventory).filter(Inventory.product_id == p.id, Inventory.status == "IN_PLACE").count()
        try:
            fc = demand_engine.forecast_sku(sku=p.sku, current_stock=inv_cnt)
        except Exception:
            fc = {"sku": p.sku, "predicted_daily_demand": None, "stockout_risk": "unknown"}
        forecasts.append({"sku": p.sku, "product_name": p.name, "in_place_count": inv_cnt, "forecast": fc})

    return {"source_type": "ML Model", "forecasts": forecasts}


def get_ai_predictions(
    db: Session,
    user: Optional[User],
    epc: Optional[str] = None,
    limit: int = 20,
) -> Dict[str, Any]:
    """Retrieve ML model registry metrics, location predictions, discrepancy risks, and audit priorities."""
    denied = _require_perm(user, "inventory:read")
    if denied:
        return denied

    limit = _clamp(limit, 1, 50)
    models = db.query(AIModel).all()
    model_info = [
        {
            "name": m.model_name,
            "type": m.model_type,
            "version": m.version,
            "is_active": m.is_active,
            "accuracy": m.accuracy,
            "f1_score": m.f1_score,
        }
        for m in models
    ]

    lp_q = db.query(LocationPrediction).options(joinedload(LocationPrediction.predicted_shelf))
    if epc:
        lp_q = lp_q.filter(LocationPrediction.epc.ilike(f"%{epc.strip()}%"))
    preds = lp_q.order_by(desc(LocationPrediction.predicted_at)).limit(limit).all()

    shelf_risks = []
    try:
        shelf_risks = DiscrepancyPredictionEngine.predict_shelf_discrepancy_risks(db)[:8]
    except Exception:
        pass

    audit_rec = []
    try:
        audit_rec = SmartAuditScheduler.generate_schedule(db)[:8]
    except Exception:
        pass

    return {
        "source_type": "ML Model",
        "models": model_info,
        "location_predictions": [
            {
                "epc": p.epc,
                "predicted_shelf": p.predicted_shelf.shelf_code if p.predicted_shelf else None,
                "predicted_state": p.predicted_state,
                "confidence": round(float(p.confidence or 0.0), 3),
                "verification_required": p.verification_required,
                "model_version": p.model_version,
                "predicted_at": _iso(p.predicted_at),
            }
            for p in preds
        ],
        "shelf_discrepancy_risks": shelf_risks,
        "recommended_audits": audit_rec,
    }


def get_system_errors(
    db: Session,
    user: Optional[User],
    source: Optional[str] = None,
    limit: int = 25,
) -> Dict[str, Any]:
    """Retrieve recent system errors, warnings, and reader connectivity events."""
    denied = _require_perm(user, "inventory:read")
    if denied:
        return denied

    q = db.query(SystemEvent)
    if source:
        q = q.filter(SystemEvent.source.ilike(f"%{source.strip()}%"))
    else:
        q = q.filter(SystemEvent.event_type.in_(["ERROR", "WARNING", "READER_DISCONNECTED", "CRITICAL"]))

    events = q.order_by(desc(SystemEvent.timestamp)).limit(_clamp(limit, 1, 50)).all()
    return {
        "source_type": "Live Database",
        "count": len(events),
        "events": [
            {
                "id": e.id,
                "source": e.source,
                "event_type": e.event_type,
                "message": sanitize_untrusted_text(e.message),
                "details": e.details,
                "timestamp": _iso(e.timestamp),
            }
            for e in events
        ],
    }


def generate_inventory_report(
    db: Session,
    user: Optional[User],
    report_type: str = "summary",
    period_hours: int = 24,
) -> Dict[str, Any]:
    """Generate a live structured warehouse report (summary, discrepancies, reader_performance, exceptions)."""
    denied = _require_perm(user, "reports:read")
    if denied:
        return denied

    period_hours = _clamp(period_hours, 1, 720)
    cutoff = datetime.now(timezone.utc) - timedelta(hours=period_hours)

    total_inv = _company_filter(db.query(Inventory), Inventory, user).count()
    in_place = _company_filter(db.query(Inventory).filter(Inventory.status == "IN_PLACE"), Inventory, user).count()
    misplaced = _company_filter(db.query(Inventory).filter(Inventory.status == "MISPLACED"), Inventory, user).count()
    missing = _company_filter(db.query(Inventory).filter(Inventory.status == "LIKELY_MISSING"), Inventory, user).count()
    unread = _company_filter(db.query(Inventory).filter(Inventory.status == "POSSIBLE_UNREAD"), Inventory, user).count()
    ambiguous = _company_filter(db.query(Inventory).filter(Inventory.status == "AMBIGUOUS"), Inventory, user).count()

    open_disc = _company_filter(
        db.query(Discrepancy).filter(Discrepancy.status.in_(["NEW", "AI_ANALYZED", "PENDING_VERIFICATION"])),
        Discrepancy,
        user,
    ).count()
    reads_period = db.query(RFIDEvent).filter(RFIDEvent.observed_at >= cutoff).count()
    online_readers = _company_filter(db.query(Reader).filter(Reader.status == "ONLINE"), Reader, user).count()
    total_readers = _company_filter(db.query(Reader), Reader, user).count()

    accuracy = round((in_place / total_inv) * 100.0, 2) if total_inv > 0 else 100.0

    return {
        "source_type": "Live Database",
        "report_type": report_type,
        "period_hours": period_hours,
        "generated_at": _iso(datetime.now(timezone.utc)),
        "kpis": {
            "total_tagged_items": total_inv,
            "in_place": in_place,
            "misplaced": misplaced,
            "likely_missing": missing,
            "possible_unread": unread,
            "ambiguous": ambiguous,
            "inventory_accuracy_pct": accuracy,
            "open_discrepancies": open_disc,
            "rfid_reads_in_period": reads_period,
            "readers_online": online_readers,
            "readers_total": total_readers,
        },
    }


def search_documentation(db: Session, query: str, top_k: int = 5) -> Dict[str, Any]:
    """Search software documentation, API docs, schema docs, and hardware guides via RAG."""
    results = RAGService.search(db, query=query, top_k=_clamp(top_k, 1, 8))
    return {
        "source_type": "Documentation",
        "query": query,
        "matches": results,
    }


def propose_warehouse_action(
    db: Session,
    user: Optional[User],
    conversation_id: str,
    action_type: str,
    title: str,
    description: str,
    payload: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Create a pending action proposal that requires explicit authorized user approval before execution.
    Allowed action_types: create_cycle_count, prepare_inventory_correction, mark_exception_for_review,
    prepare_receiving_exception, generate_discrepancy_report.
    """
    if not user:
        return {"error": "Authentication required to propose actions."}

    allowed_types = {
        "create_cycle_count",
        "prepare_inventory_correction",
        "mark_exception_for_review",
        "prepare_receiving_exception",
        "generate_discrepancy_report",
    }
    clean_type = (action_type or "").strip().lower()
    if clean_type not in allowed_types:
        return {"error": f"Unsupported action_type '{action_type}'. Allowed: {sorted(allowed_types)}"}

    proposal = AIActionProposal(
        conversation_id=conversation_id,
        user_id=user.id,
        company_id=getattr(user, "company_id", None),
        action_type=clean_type,
        title=title[:200],
        description=description[:2000],
        payload_json=payload or {},
        status="pending_approval",
    )
    db.add(proposal)
    db.commit()
    db.refresh(proposal)

    return {
        "source_type": "Action Proposal",
        "proposal_id": proposal.id,
        "action_type": proposal.action_type,
        "title": proposal.title,
        "status": proposal.status,
        "message": "Action proposal created and awaiting explicit operator/supervisor approval in the UI.",
    }


def execute_approved_action(db: Session, proposal: AIActionProposal, approver: User) -> Dict[str, Any]:
    """Executes an approved AIActionProposal with strict RBAC and AuditLog recording."""
    perm_map = {
        "create_cycle_count": "verification:write",
        "mark_exception_for_review": "verification:write",
        "prepare_inventory_correction": "reconciliation:approve",
        "prepare_receiving_exception": "wms:write",
        "generate_discrepancy_report": "reports:read",
    }
    req_perm = perm_map.get(proposal.action_type, "reconciliation:approve")
    if not user_has_permission(approver, req_perm):
        raise PermissionError(f"Role lacks '{req_perm}' permission to approve '{proposal.action_type}'.")

    payload = proposal.payload_json or {}
    result: Dict[str, Any] = {"executed": True, "action_type": proposal.action_type}

    if proposal.action_type == "create_cycle_count":
        shelf_code = str(payload.get("shelf_code") or payload.get("bin_or_shelf") or "SHELF_A")
        clist = CountList(
            name=proposal.title or f"AI Cycle Count ({shelf_code})",
            status="assigned",
            created_by=approver.name or approver.email,
            assigned_to=str(payload.get("assigned_to") or approver.name or "operator"),
            time_budget_minutes=int(payload.get("time_budget_minutes") or 30),
        )
        db.add(clist)
        db.flush()
        epcs = payload.get("epcs") if isinstance(payload.get("epcs"), list) else []
        task = CountTask(
            count_list_id=clist.id,
            bin_or_shelf=shelf_code,
            expected_epcs=epcs,
            priority_score=float(payload.get("priority_score") or 0.9),
            status="pending",
            notes=proposal.description,
        )
        db.add(task)
        result["count_list_id"] = clist.id
        result["task_id"] = task.id
        result["shelf_code"] = shelf_code

    elif proposal.action_type == "mark_exception_for_review":
        epc = str(payload.get("epc") or "")
        disc = db.query(Discrepancy).filter(Discrepancy.epc == epc).order_by(desc(Discrepancy.created_at)).first() if epc else None
        if disc:
            disc.status = "PENDING_VERIFICATION"
            disc.workflow_status = "pending_verification"
            disc.verification_required = True
            result["discrepancy_id"] = disc.id
            result["epc"] = epc
        else:
            alert = Alert(
                alert_type="operator_review",
                severity="warning",
                title=proposal.title,
                description=proposal.description,
                source=epc or "AI_ASSISTANT",
                status="active",
            )
            db.add(alert)
            db.flush()
            result["alert_id"] = alert.id

    elif proposal.action_type == "prepare_inventory_correction":
        epc = str(payload.get("epc") or "")
        inv = db.query(Inventory).filter(Inventory.epc == epc).first() if epc else None
        target_shelf_code = payload.get("target_shelf_code")
        if inv and target_shelf_code:
            shelf = db.query(Shelf).filter(Shelf.shelf_code == str(target_shelf_code)).first()
            if shelf:
                old_id = inv.expected_location_id
                inv.expected_location_id = shelf.id
                inv.status = "IN_PLACE" if inv.observed_location_id == shelf.id else inv.status
                db.add(
                    InventoryMovement(
                        epc=inv.epc,
                        from_shelf_id=old_id,
                        to_shelf_id=shelf.id,
                        movement_type="AUTHORIZED_MOVE",
                        authorized=1,
                        authorized_by=approver.name or approver.email,
                        notes=f"Approved AI proposal {proposal.id}: {proposal.description}",
                    )
                )
                result["epc"] = inv.epc
                result["new_expected_shelf"] = shelf.shelf_code
            else:
                result["note"] = f"Target shelf '{target_shelf_code}' not found; logged for manual review."
        else:
            result["note"] = "Correction prepared in audit log for operator completion."

    elif proposal.action_type == "prepare_receiving_exception":
        alert = Alert(
            alert_type="receiving_exception",
            severity="warning",
            title=proposal.title,
            description=proposal.description,
            source="WMS_RECEIVING",
            status="active",
            metadata_json=payload,
        )
        db.add(alert)
        db.flush()
        result["alert_id"] = alert.id

    elif proposal.action_type == "generate_discrepancy_report":
        result["report"] = generate_inventory_report(db, approver, report_type="discrepancies", period_hours=24)

    proposal.status = "executed"
    proposal.approved_by = approver.email or approver.name
    proposal.approved_at = datetime.now(timezone.utc)
    proposal.execution_result_json = result

    db.add(
        AuditLog(
            user_id=approver.id,
            action=f"AI_ACTION_APPROVED_{proposal.action_type.upper()}",
            entity="AIActionProposal",
            entity_id=proposal.id,
            actor=approver.email or approver.name,
            details=result,
        )
    )
    db.commit()
    return result
