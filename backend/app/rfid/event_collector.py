import asyncio
import logging
import uuid
import numpy as np
from datetime import datetime, timezone, timedelta
from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models.rfid_event import RFIDEvent, ObservationWindow
from app.models.reader import Reader, Antenna
from app.rfid.reader_manager import reader_manager
from app.rfid.operating_mode import mode_manager, OperatingMode
from app.rfid.event_normalizer import EventNormalizer
from app.realtime.websocket_manager import ws_manager
from app.services.reconciliation_service import ReconciliationService
from app.core.config import settings

logger = logging.getLogger("rfid_warehouse")

class RFIDEventCollector:
    """
    Autonomous AIoT RFID Event Collection & Processing Engine.
    Operates continuously in background:
    - Queries active reader adapter according to OperatingMode (SIMULATION | PHYSICAL | OFFLINE)
    - Strictly preserves data provenance (source='SIMULATION' vs source='PHYSICAL')
    - Extracts multi-antenna sliding observation windows
    - Triggers scheduled automated reconciliation and discrepancy reasoning
    - Broadcasts real-time WebSocket telemetry
    """

    def __init__(self, poll_interval_seconds: float = 2.0, window_duration_seconds: int = 10):
        self.poll_interval = poll_interval_seconds
        self.window_duration = window_duration_seconds
        # Multiple aggregation windows supported per Section 2.1: 5s, 10s, 15s, 30s
        self.aggregation_windows: List[int] = [5, 10, 15, 30]
        self.is_running = False
        self._task: Optional[asyncio.Task] = None
        self.recent_events_buffer: List[Dict[str, Any]] = []
        self.last_reconciliation_time = datetime.now(timezone.utc)
        self.last_heartbeat_time = datetime.now(timezone.utc)
        self.reader_outage_detected = False
        self.heartbeat_timeout_seconds = 15.0
        self.last_physical_reconnect_attempt = 0.0

    async def start(self):
        if self.is_running:
            return
        self.is_running = True
        self._task = asyncio.create_task(self._collection_loop())
        logger.info(f"Autonomous RFID Event Collector started. Active mode: {mode_manager.current_mode.value}")

    async def stop(self):
        self.is_running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
        logger.info("RFID Event Collector service stopped.")

    async def _collection_loop(self):
        """Continuous background collection loop."""
        while self.is_running:
            try:
                await self._collect_cycle()
            except Exception as e:
                logger.error(f"Error in RFID collection cycle: {e}", exc_info=True)
            await asyncio.sleep(self.poll_interval)

    async def _collect_cycle(self):
        mode = mode_manager.current_mode

        if mode == OperatingMode.OFFLINE:
            # Standby mode: no active polling
            return

        adapter = reader_manager.get_active_adapter()
        if not adapter:
            return

        now = datetime.now(timezone.utc)

        # Handle physical reader reconnection if in PHYSICAL mode
        if mode == OperatingMode.PHYSICAL and not adapter.is_connected:
            now_ts = asyncio.get_event_loop().time()
            if (now_ts - self.last_physical_reconnect_attempt) > 10.0:
                self.last_physical_reconnect_attempt = now_ts
                logger.info("Attempting scheduled reconnection to physical reader...")
                await adapter.connect()
            return

        raw_observations = await adapter.poll_observations()
        if getattr(adapter, "is_connected", False):
            self.last_heartbeat_time = now
            self.reader_outage_detected = False
        else:
            if (now - self.last_heartbeat_time).total_seconds() > self.heartbeat_timeout_seconds:
                self.reader_outage_detected = True

        if not raw_observations:
            return

        db: Session = SessionLocal()
        try:
            normalized_events = []
            source_tag = "SIMULATION" if mode == OperatingMode.SIMULATION else "PHYSICAL"

            # Map antenna ports to DB Antenna records (auto-provision Warehouse, Zone, Shelves, Reader & Antennas if missing)
            from app.models.location import Warehouse, Zone, Shelf
            shelves = db.query(Shelf).order_by(Shelf.id.asc()).all()
            antennas = db.query(Antenna).all()

            def _ensure_warehouse_zone():
                wh = db.query(Warehouse).order_by(Warehouse.id.asc()).first()
                if not wh:
                    wh = Warehouse(
                        name="Main Distribution Warehouse",
                        code="WH-MAIN",
                        description="Auto-provisioned warehouse facility",
                        company_id=None,
                    )
                    db.add(wh)
                    db.flush()
                zn = db.query(Zone).filter(Zone.warehouse_id == wh.id).order_by(Zone.id.asc()).first()
                if not zn:
                    zn = Zone(warehouse_id=wh.id, name="Zone A", code="ZONE-A")
                    db.add(zn)
                    db.flush()
                return zn

            def _shelf_code_for_port(p_num: int) -> str:
                if 1 <= p_num <= 26:
                    return f"SHELF_{chr(64 + p_num)}"
                return f"SHELF_{p_num}"

            observed_ports = sorted({int(r.get("antenna_port", 1) or 1) for r in raw_observations} | {1, 2})
            existing_ports = {a.port_number for a in antennas}
            missing_ports = [p for p in observed_ports if p not in existing_ports]

            if missing_ports:
                zn = _ensure_warehouse_zone()
                reader = db.query(Reader).first()
                if not reader:
                    reader = Reader(
                        reader_code=settings.RFID_READER_ID,
                        name=f"Fixed Reader ({settings.RFID_READER_ID})",
                        model="Aperture UHF Gateway",
                        ip_address=getattr(adapter, "ip_address", "") or settings.RFID_READER_HOST,
                        port=settings.RFID_READER_PORT,
                        protocol=settings.RFID_READER_PROTOCOL,
                        status="ONLINE",
                        last_heartbeat=now,
                        location_desc="Main Warehouse",
                        company_id=None,
                    )
                    db.add(reader)
                    db.flush()

                for p_num in missing_ports:
                    target_code = _shelf_code_for_port(p_num)
                    s_obj = db.query(Shelf).filter(Shelf.shelf_code == target_code).first()
                    if not s_obj and p_num - 1 < len(shelves):
                        s_obj = shelves[p_num - 1]
                    if not s_obj:
                        s_obj = Shelf(
                            zone_id=zn.id,
                            shelf_code=target_code,
                            name=f"Shelf {target_code.replace('SHELF_', '')}",
                            capacity=100,
                            coord_x=float((p_num - 1) * 4),
                            coord_y=0.0,
                        )
                        db.add(s_obj)
                        db.flush()
                        shelves.append(s_obj)

                    ant = Antenna(
                        reader_id=reader.id,
                        port_number=p_num,
                        antenna_code=f"ANT-{p_num:02d}",
                        shelf_id=s_obj.id,
                        tx_power_dbm=30.0,
                        gain_dbi=6.0,
                        purpose="SHELF_MONITORING",
                        is_active=True,
                    )
                    db.add(ant)
                db.flush()
                antennas = db.query(Antenna).all()
                shelves = db.query(Shelf).order_by(Shelf.id.asc()).all()

            port_to_id = {ant.port_number: ant.id for ant in antennas}
            shelf_map = {ant.port_number: ant.shelf_id for ant in antennas}
            default_ant_id = antennas[0].id
            default_shelf_id = antennas[0].shelf_id or shelves[0].id

            # Auto-sync live physical tags & inventory directly from real API host telemetry
            from app.models.rfid_tag import RFIDTag
            from app.models.inventory import Inventory
            from app.models.product import Product

            existing_inv = {inv.epc: inv for inv in db.query(Inventory).all()}

            for raw in raw_observations:
                port = raw.get("antenna_port", 1)
                ant_id = port_to_id.get(port, default_ant_id)
                observed_shelf_id = shelf_map.get(port) or default_shelf_id

                norm = EventNormalizer.normalize(
                    raw_event=raw,
                    reader_code=settings.RFID_READER_ID,
                    antenna_id=ant_id,
                    source=source_tag
                )

                if norm["valid"]:
                    normalized_events.append(norm)
                    epc = norm["epc"]

                    # Dynamically track live tag and inventory from real API host
                    if epc not in existing_inv:
                        tag = db.query(RFIDTag).filter(RFIDTag.epc == epc).first()
                        if not tag:
                            # Map newly discovered live tags to Unassigned so operators manually assign cartons & shelves
                            target_sku = "SKU-UNASSIGNED"
                            prod = db.query(Product).filter(Product.sku == target_sku).first()
                            if not prod:
                                prod = Product(
                                    sku=target_sku,
                                    name="Unassigned Live Tag",
                                    category="Unassigned",
                                    unit="piece",
                                    min_stock=1,
                                    company_id=None,
                                )
                                db.add(prod)
                                db.flush()
                            tag = RFIDTag(
                                epc=epc,
                                product_id=prod.id,
                                status="ACTIVE",
                                packaging_class="CARDBOARD",
                                assigned_at=now,
                                company_id=None,
                            )
                            db.add(tag)
                            db.flush()

                        new_inv = Inventory(
                            epc=epc,
                            product_id=tag.product_id,
                            expected_location_id=observed_shelf_id,
                            observed_location_id=observed_shelf_id,
                            status="IN_PLACE",
                            confidence=1.0,
                            last_observed_at=norm["observed_at"],
                            last_reconciled_at=now,
                            company_id=None,
                        )
                        db.add(new_inv)
                        existing_inv[epc] = new_inv
                    else:
                        inv = existing_inv[epc]
                        inv.last_observed_at = norm["observed_at"]

                    safe_raw = {
                        k: (v.isoformat() if isinstance(v, datetime) else v)
                        for k, v in (raw.get("raw_payload") if isinstance(raw.get("raw_payload"), dict) else raw).items()
                    }
                    event_row = RFIDEvent(
                        event_id=f"EVT-{uuid.uuid4().hex.upper()}",
                        epc=norm["epc"],
                        reader_id=norm["reader_id"],
                        antenna_id=norm["antenna_id"],
                        rssi_dbm=norm["rssi_dbm"],
                        frequency=norm.get("frequency"),
                        observed_at=norm["observed_at"],
                        received_at=norm["received_at"],
                        valid=True,
                        source=source_tag,
                        raw_payload=safe_raw
                    )
                    db.add(event_row)

            try:
                db.commit()
            except Exception as e:
                db.rollback()
                logger.warning(f"Warning committing normalized RFID events: {e}")

            # Append to sliding in-memory buffer (keep last 30s)
            self.recent_events_buffer.extend(normalized_events)
            cutoff = now - timedelta(seconds=30)
            self.recent_events_buffer = [
                e for e in self.recent_events_buffer
                if e.get("observed_at", now) >= cutoff
            ]

            # Aggregate ObservationWindows across active EPCs
            self._record_observation_windows(db, normalized_events, now, source_tag)

            # Broadcast live events to WebSocket subscribers
            if normalized_events:
                broadcast_sample = normalized_events[:50]
                await ws_manager.broadcast("rfid-events", {
                    "type": "RFID_OBSERVATIONS",
                    "mode": mode.value,
                    "source": source_tag,
                    "count": len(normalized_events),
                    "events": [
                        {
                            "event_id": e["event_id"],
                            "epc": e["epc"],
                            "reader_id": e["reader_id"],
                            "antenna_id": e["antenna_id"],
                            "antenna_port": e.get("raw_payload", {}).get("antenna_port", 1),
                            "rssi_dbm": e["rssi_dbm"],
                            "frequency": e.get("frequency"),
                            "source": source_tag,
                            "observed_at": e["observed_at"].isoformat()
                        }
                        for e in broadcast_sample
                    ]
                })

            # Autonomous Scheduled Reconciliation (every 6 seconds)
            if (now - self.last_reconciliation_time).total_seconds() >= 6.0:
                self.last_reconciliation_time = now
                await ReconciliationService.reconcile_all(
                    db=db,
                    recent_events=self.recent_events_buffer
                )

        finally:
            db.close()

    def _record_observation_windows(
        self,
        db: Session,
        events: List[Dict[str, Any]],
        now: datetime,
        source: str
    ):
        """Builds aggregated observation window features per EPC."""
        epc_groups: Dict[str, List[Dict[str, Any]]] = {}
        for evt in events:
            epc = evt["epc"]
            if epc not in epc_groups:
                epc_groups[epc] = []
            epc_groups[epc].append(evt)

        for epc, evts in epc_groups.items():
            for duration in self.aggregation_windows:
                w_start = now - timedelta(seconds=duration)
                w_evts = [e for e in evts if e.get("observed_at", now) >= w_start]
                w_rssis = [e["rssi_dbm"] for e in w_evts]
                w_med_rssi = float(np.median(w_rssis)) if w_rssis else -90.0

                w_port_counts = {}
                for e in w_evts:
                    port = e.get("raw_payload", {}).get("antenna_port", e["antenna_id"])
                    w_port_counts[port] = w_port_counts.get(port, 0) + 1

                w_primary_port = max(w_port_counts, key=w_port_counts.get) if w_port_counts else 1

                obs_window = ObservationWindow(
                    epc=epc,
                    window_start=w_start,
                    window_end=now,
                    features={
                        "window_duration_seconds": duration,
                        "total_reads": len(w_evts),
                        "antenna_port_counts": w_port_counts,
                        "median_rssi_dbm": round(w_med_rssi, 1),
                        "rssi_variance": round(float(np.var(w_rssis)), 2) if len(w_rssis) > 1 else 0.0
                    },
                    primary_antenna_id=w_primary_port,
                    total_read_count=len(w_evts),
                    median_rssi=round(w_med_rssi, 1),
                    source=source,
                    created_at=now
                )
                db.add(obs_window)
        try:
            db.commit()
        except Exception:
            db.rollback()

event_collector = RFIDEventCollector()
