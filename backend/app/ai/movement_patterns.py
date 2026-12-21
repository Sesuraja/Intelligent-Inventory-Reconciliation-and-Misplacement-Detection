from collections import defaultdict, Counter
from typing import Dict, Any, List
from sqlalchemy.orm import Session

from app.models.inventory import Inventory, InventoryMovement
from app.models.location import Shelf


class MovementPatternEngine:
    """
    Core AI #11: Inventory Movement Pattern Analysis.
    Dynamically learns typical SKU/product movement routes and time-of-day
    windows from InventoryMovement history and flags abnormal transitions.
    """

    version = "movement-pattern-v1.0"

    @staticmethod
    def _time_bucket(dt) -> str:
        if dt is None:
            return "UNKNOWN"
        hr = dt.hour
        if 5 <= hr < 12:
            return "MORNING"
        if 12 <= hr < 17:
            return "AFTERNOON"
        if 17 <= hr < 22:
            return "EVENING"
        return "NIGHT"

    @classmethod
    def analyze_patterns(cls, db: Session) -> Dict[str, Any]:
        movements = db.query(InventoryMovement).order_by(InventoryMovement.timestamp.desc()).all()
        shelves = {s.id: s.shelf_code for s in db.query(Shelf).all()}
        inv_by_epc = {i.epc: i for i in db.query(Inventory).all()}

        # Count transitions per SKU (or EPC prefix fallback)
        route_counts: Dict[str, Counter] = defaultdict(Counter)
        route_buckets: Dict[tuple, Counter] = defaultdict(Counter)
        sku_totals: Counter = Counter()

        for mv in movements:
            inv = inv_by_epc.get(mv.epc)
            sku = inv.product.sku if (inv and inv.product) else mv.epc
            from_code = shelves.get(mv.from_shelf_id, "EXTERNAL")
            to_code = shelves.get(mv.to_shelf_id, "UNKNOWN")
            route = (from_code, to_code)
            route_counts[sku][route] += 1
            route_buckets[(sku, route)][cls._time_bucket(mv.timestamp)] += 1
            sku_totals[sku] += 1

        learned_patterns: List[Dict[str, Any]] = []
        for sku, counter in route_counts.items():
            total = sku_totals[sku]
            for (from_c, to_c), cnt in counter.most_common(3):
                share = round(cnt / total, 3) if total > 0 else 0.0
                top_bucket = route_buckets[(sku, (from_c, to_c))].most_common(1)[0][0]
                learned_patterns.append({
                    "sku": sku,
                    "from_shelf": from_c,
                    "to_shelf": to_c,
                    "occurrences": cnt,
                    "route_share": share,
                    "typical_time_window": top_bucket,
                })

        learned_patterns.sort(key=lambda x: x["occurrences"], reverse=True)

        # Detect abnormal movements dynamically
        abnormal_movements: List[Dict[str, Any]] = []
        for mv in movements[:200]:
            inv = inv_by_epc.get(mv.epc)
            sku = inv.product.sku if (inv and inv.product) else mv.epc
            from_code = shelves.get(mv.from_shelf_id, "EXTERNAL")
            to_code = shelves.get(mv.to_shelf_id, "UNKNOWN")
            route = (from_code, to_code)
            total = sku_totals[sku]
            cnt = route_counts[sku][route]
            share = (cnt / total) if total > 0 else 1.0

            reasons: List[str] = []
            anomaly_score = 0.0

            if mv.authorized == 0:
                reasons.append("Unauthorized / unrecorded transfer")
                anomaly_score += 0.6
            if total >= 3 and share < 0.2:
                reasons.append(f"Rare route for {sku} (only {round(share * 100, 1)}% of historical moves)")
                anomaly_score += 0.35
            bucket = cls._time_bucket(mv.timestamp)
            if bucket == "NIGHT":
                reasons.append("Off-hours movement (NIGHT window)")
                anomaly_score += 0.25

            if reasons:
                abnormal_movements.append({
                    "movement_id": mv.id,
                    "epc": mv.epc,
                    "sku": sku,
                    "from_shelf": from_code,
                    "to_shelf": to_code,
                    "movement_type": mv.movement_type,
                    "time_window": bucket,
                    "timestamp": mv.timestamp.isoformat() if mv.timestamp else None,
                    "anomaly_score": round(min(1.0, anomaly_score), 2),
                    "reasons": reasons,
                })

        abnormal_movements.sort(key=lambda x: x["anomaly_score"], reverse=True)

        return {
            "total_movements_analyzed": len(movements),
            "learned_patterns": learned_patterns[:25],
            "abnormal_movements": abnormal_movements[:25],
            "model_version": cls.version,
        }
