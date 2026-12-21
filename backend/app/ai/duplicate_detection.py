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
            a.id: (a.shelf.shelf_code if a.shelf else None, a.antenna_code)
            for a in db.query(Antenna).all()
        }
        epc_shelf_reads: Dict[str, Dict[str, List[RFIDEvent]]] = defaultdict(lambda: defaultdict(list))
        for ev in recent_events:
            sc, _ = ant_shelf_map.get(ev.antenna_id, (None, None))
            if sc:
                epc_shelf_reads[ev.epc][sc].append(ev)

        for epc, shelf_evs in epc_shelf_reads.items():
            if len(shelf_evs) >= 2:
                shelves_sorted = sorted(shelf_evs.keys())
                evs_a = shelf_evs[shelves_sorted[0]]
                evs_b = shelf_evs[shelves_sorted[1]]
                t_a = max(e.observed_at for e in evs_a)
                t_b = max(e.observed_at for e in evs_b)
                if abs((t_a - t_b).total_seconds()) <= 5.0:
                    rssi_a = round(sum(e.rssi_dbm for e in evs_a) / len(evs_a), 1)
                    rssi_b = round(sum(e.rssi_dbm for e in evs_b) / len(evs_b), 1)
                    _, ant_a = ant_shelf_map.get(evs_a[0].antenna_id, (None, "N/A"))
                    _, ant_b = ant_shelf_map.get(evs_b[0].antenna_id, (None, "N/A"))
                    conflicts.append({
                        "epc": epc,
                        "conflict_type": "POSSIBLE_CROSS_READ_OVERLAP",
                        "severity": "MEDIUM",
                        "primary_sku": inv_by_epc[epc].product.sku if epc in inv_by_epc and inv_by_epc[epc].product else None,
                        "conflicting_sku": None,
                        "expected_shelf": shelves_sorted[0],
                        "conflicting_shelf": shelves_sorted[1],
                        "evidence": {
                            "shelf_a": {"shelf": shelves_sorted[0], "antenna": ant_a, "reads": len(evs_a), "avg_rssi_dbm": rssi_a, "last_seen_utc": t_a.isoformat()},
                            "shelf_b": {"shelf": shelves_sorted[1], "antenna": ant_b, "reads": len(evs_b), "avg_rssi_dbm": rssi_b, "last_seen_utc": t_b.isoformat()},
                        },
                        "reason": (
                            f"Possible antenna overlap / cross-read (not a confirmed clone): EPC {epc} read within 5s at "
                            f"{shelves_sorted[0]} ({ant_a}, {len(evs_a)} reads, avg {rssi_a} dBm) and "
                            f"{shelves_sorted[1]} ({ant_b}, {len(evs_b)} reads, avg {rssi_b} dBm)."
                        ),
                        "recommended_action": "Verify physical shelf location and check adjacent antenna TX power / overlap.",
                    })

        return {
            "total_epcs_scanned": len(inv_by_epc),
            "conflicts_detected": len(conflicts),
            "conflicts": conflicts,
            "model_version": cls.version,
        }
