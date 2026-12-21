from datetime import datetime, timezone
from typing import Dict, Any, List, Optional
from sqlalchemy.orm import Session

from app.models.location import Shelf
from app.models.inventory import Inventory
from app.models.cycle_count import CountTask
from app.models.discrepancy import VerificationLog
from app.models.wms import WMSOrder, WMSOrderLine
from app.ai.discrepancy_prediction import DiscrepancyPredictionEngine


class SmartAuditScheduler:
    """
    Core AI #12: Smart Audit Scheduling.
    Dynamically recommends WHEN each storage location should be physically audited
    by combining predicted discrepancy risk, actual days since last physical audit
    (CountTask / VerificationLog / reconciliation), and upcoming pending WMS orders.
    """

    version = "audit-scheduler-v1.0"

    @classmethod
    def get_days_since_last_audit(cls, db: Session, shelf: Shelf) -> tuple[int, Optional[str]]:
        now = datetime.now(timezone.utc)
        latest_dt: Optional[datetime] = None

        last_count = (
            db.query(CountTask)
            .filter(CountTask.bin_or_shelf == shelf.shelf_code, CountTask.scanned_at.isnot(None))
            .order_by(CountTask.scanned_at.desc())
            .first()
        )
        if last_count and last_count.scanned_at:
            latest_dt = last_count.scanned_at

        last_verif = (
            db.query(VerificationLog)
            .filter(VerificationLog.actual_location_id == shelf.id)
            .order_by(VerificationLog.timestamp.desc())
            .first()
        )
        if last_verif and last_verif.timestamp:
            if latest_dt is None or last_verif.timestamp > latest_dt:
                latest_dt = last_verif.timestamp

        if latest_dt is None:
            last_inv = (
                db.query(Inventory)
                .filter(Inventory.expected_location_id == shelf.id, Inventory.last_reconciled_at.isnot(None))
                .order_by(Inventory.last_reconciled_at.desc())
                .first()
            )
            if last_inv and last_inv.last_reconciled_at:
                latest_dt = last_inv.last_reconciled_at

        if latest_dt is None:
            return 30, None

        if latest_dt.tzinfo is None:
            latest_dt = latest_dt.replace(tzinfo=timezone.utc)
        days = max(0, (now - latest_dt).days)
        return days, latest_dt.isoformat()

    @classmethod
    def generate_schedule(cls, db: Session) -> List[Dict[str, Any]]:
        risk_rows = DiscrepancyPredictionEngine.predict_shelf_discrepancy_risks(db)
        shelves_by_id = {s.id: s for s in db.query(Shelf).all()}

        # Check pending WMS orders targeting each shelf
        pending_orders = (
            db.query(WMSOrder)
            .filter(WMSOrder.status.in_(["PENDING", "PROCESSING"]))
            .all()
        )
        pending_by_shelf: Dict[int, List[str]] = {}
        for order in pending_orders:
            for line in order.lines:
                if line.target_shelf_id:
                    pending_by_shelf.setdefault(line.target_shelf_id, []).append(
                        f"{order.order_number} ({order.order_type})"
                    )

        schedule: List[Dict[str, Any]] = []
        for r in risk_rows:
            shelf = shelves_by_id.get(r["shelf_id"])
            if not shelf:
                continue

            days_since, last_audit_iso = cls.get_days_since_last_audit(db, shelf)
            upcoming_orders = pending_by_shelf.get(shelf.id, [])

            staleness_boost = min(30.0, days_since * 1.2)
            order_boost = 15.0 if upcoming_orders else 0.0
            urgency_score = round(min(100.0, (r["risk_score"] * 0.65) + staleness_boost + order_boost), 1)

            if urgency_score >= 65.0 or (r["risk_level"] == "HIGH" and upcoming_orders):
                recommended_window = "TODAY"
            elif upcoming_orders and urgency_score >= 35.0:
                recommended_window = "BEFORE_NEXT_SHIPMENT"
            elif urgency_score >= 35.0 or days_since >= 14:
                recommended_window = "THIS_WEEK"
            else:
                recommended_window = "ROUTINE"

            reasons = list(r["signals"])
            reasons.append(f"{days_since} day(s) since last audit")
            if upcoming_orders:
                reasons.append(f"Upcoming order(s): {', '.join(upcoming_orders[:2])}")

            est_minutes = max(5, round(5 + r["items_count"] * 0.8 + r["open_discrepancies"] * 3))

            schedule.append({
                "shelf_id": shelf.id,
                "shelf_code": shelf.shelf_code,
                "zone_name": r["zone_name"],
                "urgency_score": urgency_score,
                "risk_score": r["risk_score"],
                "risk_level": r["risk_level"],
                "recommended_window": recommended_window,
                "days_since_last_audit": days_since,
                "last_audit_at": last_audit_iso,
                "upcoming_orders": upcoming_orders,
                "estimated_minutes": est_minutes,
                "reasons": reasons,
                "model_version": cls.version,
            })

        schedule.sort(key=lambda x: x["urgency_score"], reverse=True)
        return schedule
