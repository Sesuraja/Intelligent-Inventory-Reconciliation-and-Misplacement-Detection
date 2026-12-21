from datetime import datetime, timezone, timedelta
from typing import Dict, Any, List
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.models.location import Shelf
from app.models.inventory import Inventory, InventoryMovement
from app.models.discrepancy import Discrepancy
from app.models.rfid_event import RFIDEvent
from app.models.reader import Antenna, Reader
from app.models.wms import WMSInventory


class DiscrepancyPredictionEngine:
    """
    Core AI #8: Inventory Discrepancy Prediction.
    Dynamically predicts which inventory locations (shelves) are likely to develop
    discrepancies based on missed-read rates, unrecorded movements, historical
    discrepancies, reader health, and WMS stock mismatches.
    """

    version = "discrepancy-pred-v1.0"

    @classmethod
    def predict_shelf_discrepancy_risks(cls, db: Session) -> List[Dict[str, Any]]:
        shelves = db.query(Shelf).all()
        if not shelves:
            return []

        now = datetime.now(timezone.utc)
        recent_cutoff = now - timedelta(hours=24)

        results: List[Dict[str, Any]] = []
        for shelf in shelves:
            items = db.query(Inventory).filter(Inventory.expected_location_id == shelf.id).all()
            item_count = len(items)

            # 1. Historical & open discrepancies on this shelf
            total_disc = db.query(Discrepancy).filter(
                Discrepancy.expected_location_id == shelf.id
            ).count()
            open_disc = db.query(Discrepancy).filter(
                Discrepancy.expected_location_id == shelf.id,
                Discrepancy.status.in_(["NEW", "AI_ANALYZED", "PENDING_VERIFICATION"])
            ).count()

            # 2. Unrecorded / unauthorized movements involving this shelf
            unauth_moves = db.query(InventoryMovement).filter(
                ((InventoryMovement.from_shelf_id == shelf.id) | (InventoryMovement.to_shelf_id == shelf.id)),
                InventoryMovement.authorized == 0
            ).count()

            # 3. Missed-read / unread / missing items currently on this shelf
            unread_or_missing = sum(
                1 for i in items
                if i.status in ("POSSIBLE_UNREAD", "LIKELY_MISSING", "MISPLACED", "AMBIGUOUS")
            )
            missed_read_rate = (unread_or_missing / item_count) if item_count > 0 else 0.0

            # 4. Reader / antenna health & recent RF activity (from Inventory.last_observed_at — avoids scanning 300k+ RFIDEvent rows)
            antennas = db.query(Antenna).filter(Antenna.shelf_id == shelf.id).all()
            offline_antennas = sum(
                1 for ant in antennas
                if not ant.is_active or (ant.reader and ant.reader.status != "ONLINE")
            )
            recent_reads = sum(
                1 for i in items
                if i.last_observed_at and (
                    (i.last_observed_at.replace(tzinfo=timezone.utc) if i.last_observed_at.tzinfo is None else i.last_observed_at)
                    >= recent_cutoff
                )
            )

            # 5. WMS vs RFID expected location mismatches
            wms_items = db.query(WMSInventory).filter(WMSInventory.expected_shelf_id == shelf.id).all()
            wms_epcs = {w.epc for w in wms_items}
            inv_epcs = {i.epc for i in items}
            wms_mismatch_count = len(wms_epcs.symmetric_difference(inv_epcs))

            # Dynamic composite risk score (0 - 100)
            disc_pts = min(35.0, (open_disc * 12.0) + (total_disc * 3.0))
            move_pts = min(25.0, unauth_moves * 8.0)
            read_pts = min(20.0, (missed_read_rate * 20.0) + (offline_antennas * 6.0))
            wms_pts = min(20.0, wms_mismatch_count * 5.0)

            risk_score = round(min(100.0, disc_pts + move_pts + read_pts + wms_pts), 1)
            probability = round(min(0.99, risk_score / 100.0), 3)

            if risk_score >= 60.0:
                risk_level = "HIGH"
            elif risk_score >= 30.0:
                risk_level = "MEDIUM"
            else:
                risk_level = "LOW"

            signals: List[str] = []
            if open_disc > 0:
                signals.append(f"{open_disc} open discrepancy(ies)")
            if total_disc > open_disc:
                signals.append(f"{total_disc} historical discrepancy(ies)")
            if unauth_moves > 0:
                signals.append(f"{unauth_moves} unrecorded/unauthorized movement(s)")
            if unread_or_missing > 0:
                signals.append(f"{unread_or_missing}/{item_count} items with missed reads or anomalies")
            if offline_antennas > 0:
                signals.append(f"{offline_antennas} antenna/reader(s) offline or inactive")
            if wms_mismatch_count > 0:
                signals.append(f"{wms_mismatch_count} WMS-to-RFID stock mismatch(es)")
            if not signals:
                signals.append("Stable reads and consistent stock records")

            results.append({
                "shelf_id": shelf.id,
                "shelf_code": shelf.shelf_code,
                "zone_name": shelf.zone.name if shelf.zone else "Unassigned",
                "risk_score": risk_score,
                "predicted_discrepancy_probability": probability,
                "risk_level": risk_level,
                "items_count": item_count,
                "open_discrepancies": open_disc,
                "unauthorized_movements": unauth_moves,
                "missed_read_rate": round(missed_read_rate, 3),
                "wms_mismatches": wms_mismatch_count,
                "recent_24h_reads": recent_reads,
                "signals": signals,
                "model_version": cls.version,
            })

        results.sort(key=lambda r: r["risk_score"], reverse=True)
        return results
