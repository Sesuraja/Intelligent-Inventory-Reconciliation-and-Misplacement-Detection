from datetime import datetime, timezone, timedelta
from typing import Dict, Any, List
from collections import defaultdict
from sqlalchemy.orm import Session

from app.models.inventory import Inventory
from app.models.rfid_tag import RFIDTag, TagAssignmentHistory
from app.models.rfid_event import RFIDEvent
from app.models.wms import WMSInventory
from app.models.reader import Antenna


class DuplicateDetectionEngine:
    """
    Core AI #10: Duplicate Inventory Detection.
    Dynamically inspects RFIDTag, Inventory, WMSInventory, TagAssignmentHistory,
    and simultaneous multi-shelf RFIDEvent reads to detect suspicious duplicate
    product identities, EPC mapping conflicts, or cloned/cross-mapped tags.
    """

    version = "duplicate-det-v1.0"

    @classmethod
    def detect_duplicates(cls, db: Session) -> Dict[str, Any]:
        conflicts: List[Dict[str, Any]] = []

        # 1. Cross-check Inventory vs WMSInventory for same EPC mapped to different SKU or Shelf
        inv_by_epc = {row.epc: row for row in db.query(Inventory).all()}
        wms_by_epc = {row.epc: row for row in db.query(WMSInventory).all()}
        tags_by_epc = {row.epc: row for row in db.query(RFIDTag).all()}

        for epc, inv in inv_by_epc.items():
            wms = wms_by_epc.get(epc)
            tag = tags_by_epc.get(epc)
            if wms and inv.product and wms.sku != inv.product.sku:
                conflicts.append({
                    "epc": epc,
                    "conflict_type": "SKU_MAPPING_CONFLICT",
                    "severity": "HIGH",
                    "primary_sku": inv.product.sku,
                    "conflicting_sku": wms.sku,
                    "expected_shelf": inv.expected_shelf.shelf_code if inv.expected_shelf else None,
                    "conflicting_shelf": wms.expected_shelf.shelf_code if wms.expected_shelf else None,
                    "reason": f"EPC {epc} is mapped to SKU {inv.product.sku} in RFID Inventory but SKU {wms.sku} in WMS.",
                    "recommended_action": "Verify physical tag label and reconcile EPC-to-SKU binding.",
                })
            if tag and inv.product_id != tag.product_id:
                conflicts.append({
                    "epc": epc,
                    "conflict_type": "TAG_PRODUCT_MISMATCH",
                    "severity": "HIGH",
                    "primary_sku": inv.product.sku if inv.product else None,
                    "conflicting_sku": tag.product.sku if tag.product else None,
                    "expected_shelf": inv.expected_shelf.shelf_code if inv.expected_shelf else None,
                    "conflicting_shelf": None,
                    "reason": f"RFIDTag record and Inventory record point to different products for EPC {epc}.",
                    "recommended_action": "Re-provision tag assignment in Inventory & Tag Registry.",
                })

        # 2. Rapid tag reassignment history (multiple product bindings for same EPC)
        reassignments = db.query(TagAssignmentHistory).all()
        hist_by_epc: Dict[str, List[TagAssignmentHistory]] = defaultdict(list)
        for h in reassignments:
            hist_by_epc[h.epc].append(h)

        for epc, history in hist_by_epc.items():
            distinct_products = {h.new_product_id for h in history}
            if len(distinct_products) > 1:
                conflicts.append({
                    "epc": epc,
                    "conflict_type": "DUPLICATE_EPC_REASSIGNMENT",
                    "severity": "MEDIUM",
                    "primary_sku": inv_by_epc[epc].product.sku if epc in inv_by_epc and inv_by_epc[epc].product else None,
                    "conflicting_sku": None,
                    "expected_shelf": inv_by_epc[epc].expected_shelf.shelf_code if epc in inv_by_epc and inv_by_epc[epc].expected_shelf else None,
                    "conflicting_shelf": None,
                    "reason": f"EPC {epc} has {len(history)} assignment changes across {len(distinct_products)} different products.",
                    "recommended_action": "Audit tag lifecycle history to ensure old tag was retired before reuse.",
                })

        # 3. Simultaneous multi-shelf detections (possible cloned EPC)
        recent_cutoff = datetime.now(timezone.utc) - timedelta(minutes=15)
        recent_events = (
            db.query(RFIDEvent)
            .filter(RFIDEvent.observed_at >= recent_cutoff, RFIDEvent.valid == True)
            .order_by(RFIDEvent.observed_at.desc())
            .all()
        )
        ant_shelf_map = {
            a.id: (a.shelf.shelf_code if a.shelf else None)
            for a in db.query(Antenna).all()
        }
        epc_shelf_reads: Dict[str, Dict[str, List[datetime]]] = defaultdict(lambda: defaultdict(list))
        for ev in recent_events:
            sc = ant_shelf_map.get(ev.antenna_id)
            if sc:
                epc_shelf_reads[ev.epc][sc].append(ev.observed_at)

        for epc, shelf_times in epc_shelf_reads.items():
            if len(shelf_times) >= 2:
                shelves_sorted = sorted(shelf_times.keys())
                # Check if reads at different shelves occurred within 5 seconds of each other
                t_a = max(shelf_times[shelves_sorted[0]])
                t_b = max(shelf_times[shelves_sorted[1]])
                if abs((t_a - t_b).total_seconds()) <= 5.0:
                    conflicts.append({
                        "epc": epc,
                        "conflict_type": "SIMULTANEOUS_MULTI_SHELF_READ",
                        "severity": "HIGH",
                        "primary_sku": inv_by_epc[epc].product.sku if epc in inv_by_epc and inv_by_epc[epc].product else None,
                        "conflicting_sku": None,
                        "expected_shelf": shelves_sorted[0],
                        "conflicting_shelf": shelves_sorted[1],
                        "reason": f"EPC {epc} detected simultaneously at {shelves_sorted[0]} and {shelves_sorted[1]} within 5s (possible cloned tag or strong cross-read).",
                        "recommended_action": "Inspect both shelves physically and check antenna TX power / cross-read calibration.",
                    })

        return {
            "total_epcs_scanned": len(inv_by_epc),
            "conflicts_detected": len(conflicts),
            "conflicts": conflicts,
            "model_version": cls.version,
        }
