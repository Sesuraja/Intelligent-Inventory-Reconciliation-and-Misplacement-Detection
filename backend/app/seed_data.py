"""
Live UHF RFID Hardware and Telemetry Synchronization Engine.
Initializes database schema and synchronizes live observations from the
configured Aperture UHF RFID Gateway without any hardcoded demo/test data.
"""

import uuid
import httpx
from datetime import datetime, timezone
from typing import Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import text

from app.core.database import SessionLocal, Base, engine
from app.core.config import settings
from app.models.user import Role
from app.models.location import Warehouse, Zone, Shelf
from app.models.product import Product
from app.models.rfid_tag import RFIDTag
from app.models.reader import Reader, Antenna
from app.models.inventory import Inventory, InventoryMovement
from app.models.discrepancy import Discrepancy
from app.models.wms import WMSInventory
from app.models.rfid_event import RFIDEvent
from app.services.reconciliation_service import ReconciliationService


def _migrate_schema():
    """Ensures database schema migrations are applied safely for SQLite/PostgreSQL."""
    try:
        with engine.begin() as conn:
            if settings.DATABASE_URL.startswith("sqlite"):
                # rfid_events.source
                res = conn.execute(text("PRAGMA table_info(rfid_events)")).fetchall()
                col_names = [r[1] for r in res]
                if col_names and "source" not in col_names:
                    conn.execute(text("ALTER TABLE rfid_events ADD COLUMN source VARCHAR(20) DEFAULT 'PHYSICAL'"))

                # observation_windows.source
                res2 = conn.execute(text("PRAGMA table_info(observation_windows)")).fetchall()
                col_names2 = [r[1] for r in res2]
                if col_names2 and "source" not in col_names2:
                    conn.execute(text("ALTER TABLE observation_windows ADD COLUMN source VARCHAR(20) DEFAULT 'PHYSICAL'"))

                # rfid_tags columns
                res_tags = conn.execute(text("PRAGMA table_info(rfid_tags)")).fetchall()
                col_tags = [r[1] for r in res_tags]
                if col_tags:
                    if "pallet_id" not in col_tags:
                        conn.execute(text("ALTER TABLE rfid_tags ADD COLUMN pallet_id VARCHAR(50)"))
                    if "carton_id" not in col_tags:
                        conn.execute(text("ALTER TABLE rfid_tags ADD COLUMN carton_id VARCHAR(50)"))
                    if "retired_at" not in col_tags:
                        conn.execute(text("ALTER TABLE rfid_tags ADD COLUMN retired_at DATETIME"))
                    if "retirement_reason" not in col_tags:
                        conn.execute(text("ALTER TABLE rfid_tags ADD COLUMN retirement_reason VARCHAR(255)"))

                # wms_transactions columns
                res_tx = conn.execute(text("PRAGMA table_info(wms_transactions)")).fetchall()
                col_tx = [r[1] for r in res_tx]
                if col_tx:
                    if "is_reversed" not in col_tx:
                        conn.execute(text("ALTER TABLE wms_transactions ADD COLUMN is_reversed BOOLEAN DEFAULT 0"))
                    if "reversal_of_transaction_id" not in col_tx:
                        conn.execute(text("ALTER TABLE wms_transactions ADD COLUMN reversal_of_transaction_id INTEGER"))
                    if "approval_status" not in col_tx:
                        conn.execute(text("ALTER TABLE wms_transactions ADD COLUMN approval_status VARCHAR(30) DEFAULT 'PENDING'"))
                    if "approved_by" not in col_tx:
                        conn.execute(text("ALTER TABLE wms_transactions ADD COLUMN approved_by VARCHAR(100)"))
                    if "approved_at" not in col_tx:
                        conn.execute(text("ALTER TABLE wms_transactions ADD COLUMN approved_at DATETIME"))
    except Exception as e:
        print(f"Schema migration notice: {e}")


def seed_database():
    """
    Initializes database schema, minimal infrastructure (only if empty),
    and synchronizes live observations from the configured UHF RFID Gateway.
    """
    Base.metadata.create_all(bind=engine)
    _migrate_schema()
    db: Session = SessionLocal()

    try:
        now = datetime.now(timezone.utc)

        # 1. System Roles (only if empty)
        if db.query(Role).count() == 0:
            for rname, rdesc in [
                ("Administrator", "Full system access"),
                ("Warehouse Manager", "Inventory, exceptions, reports"),
                ("Warehouse Operator", "View, verify, resolve assigned exceptions"),
                ("Technical Engineer", "Readers, antennas, calibration, models"),
            ]:
                db.add(Role(role_name=rname, description=rdesc))
            db.flush()

        # 2. Minimal Warehouse / Zone / Shelves (only if completely empty)
        wh = db.query(Warehouse).first()
        if not wh:
            wh = Warehouse(name="Primary Warehouse", code="WH-01", description="Live UHF RFID Facility")
            db.add(wh)
            db.flush()

        zone = db.query(Zone).first()
        if not zone:
            zone = Zone(warehouse_id=wh.id, name="Zone A", code="ZONE-A")
            db.add(zone)
            db.flush()

        if db.query(Shelf).count() == 0:
            db.add(Shelf(zone_id=zone.id, shelf_code="SHELF_A", name="Shelf A", capacity=50, coord_x=2.0, coord_y=1.0))
            db.add(Shelf(zone_id=zone.id, shelf_code="SHELF_B", name="Shelf B", capacity=50, coord_x=5.0, coord_y=1.0))
            db.flush()
        shelf_objs: Dict[str, Shelf] = {s.shelf_code: s for s in db.query(Shelf).all()}

        # 3. Fixed Gateway Reader & Antennas (only if empty)
        reader = db.query(Reader).filter(Reader.reader_code == settings.RFID_READER_ID).first()
        if not reader:
            reader = Reader(
                reader_code=settings.RFID_READER_ID,
                name="UHF Fixed Gateway",
                model="HTTP Gateway (2-Port)",
                ip_address=settings.RFID_GATEWAY_URL.replace("https://", "").replace("http://", "").split("/")[0],
                port=443,
                protocol="HTTP_GATEWAY",
                status="ONLINE",
                last_heartbeat=now,
            )
            db.add(reader)
            db.flush()

        default_shelf_a = shelf_objs.get("SHELF_A") or next(iter(shelf_objs.values()), None)
        default_shelf_b = shelf_objs.get("SHELF_B") or default_shelf_a
        for acode, port, shelf_obj in [("ANT-01", 1, default_shelf_a), ("ANT-02", 2, default_shelf_b)]:
            if not shelf_obj:
                continue
            ant = db.query(Antenna).filter(Antenna.reader_id == reader.id, Antenna.port_number == port).first()
            if not ant:
                db.add(Antenna(
                    reader_id=reader.id,
                    antenna_code=acode,
                    port_number=port,
                    shelf_id=shelf_obj.id,
                    tx_power_dbm=30.0,
                    gain_dbi=6.0,
                    beam_angle_deg=70.0,
                    is_active=True,
                ))
                db.flush()

        # 4. Synchronize Live Data Exclusively From Gateway API
        sync_count = _sync_live_gateway_telemetry(db, shelf_objs)
        print(f"Synchronized {sync_count} live RFID tags from Gateway API.")

        db.commit()

    finally:
        db.close()


def _sync_live_gateway_telemetry(db: Session, shelf_objs: Dict[str, Shelf], prod_map: Dict[str, Product] = None) -> int:
    """
    Fetches real-time telemetry EXCLUSIVELY from the live Aperture Gateway latest endpoint:
    - https://gateway.apertureventurestudio.com/api/v1/gateway/uhfrfid/telemetry/latest
    Keeps only the tags actively present in the latest host API data.
    """
    now = datetime.now(timezone.utc)
    default_shelf = next(iter(shelf_objs.values()), None) or db.query(Shelf).first()
    port_shelf_map = {
        a.port_number: a.shelf_id
        for a in db.query(Antenna).all()
        if a.shelf_id is not None
    }
    fallback_shelf_id = default_shelf.id if default_shelf else 1

    if not prod_map:
        prod_map = {p.sku: p for p in db.query(Product).filter(Product.sku.in_(["SKU-UNASSIGNED", "SKU-UHF-LIVE"])).all()}
    prod_unassigned = prod_map.get("SKU-UNASSIGNED")
    if not prod_unassigned:
        prod_unassigned = Product(
            sku="SKU-UNASSIGNED",
            name="Unassigned Live Tag",
            category="Unassigned",
            unit="piece",
            min_stock=1,
        )
        db.add(prod_unassigned)
        db.flush()

    discovered_epcs: Dict[str, Dict[str, Any]] = {}
    total_events_ingested = 0

    # Fetch EXCLUSIVELY from the live latest host API endpoint
    try:
        latest_url = settings.RFID_GATEWAY_LATEST_ENDPOINT
        if not latest_url.startswith("http"):
            latest_url = f"{settings.RFID_GATEWAY_URL.rstrip('/')}/{latest_url.lstrip('/')}"
        resp_l = httpx.get(latest_url, timeout=10.0)
        if resp_l.status_code == 200:
            payload_l = resp_l.json()
            items_l = payload_l.get("data", {}).get("data", [])
            for it in items_l:
                epc = it.get("epc")
                if not epc:
                    continue
                ant = int(it.get("ant", 1))
                rssi_val = it.get("rssi", 75)
                rssi_dbm = -abs(float(rssi_val)) if rssi_val is not None else -75.0
                ts_str = it.get("timestamp", "")
                try:
                    ts = datetime.fromisoformat(ts_str.replace(" ", "T")) if ts_str else now
                except Exception:
                    ts = now

                evt = RFIDEvent(
                    event_id=f"EVT-{uuid.uuid4().hex.upper()}",
                    reader_id=settings.RFID_READER_ID,
                    antenna_id=ant,
                    epc=epc,
                    rssi_dbm=rssi_dbm,
                    frequency=866.3,
                    source="PHYSICAL",
                    observed_at=ts,
                    received_at=now,
                    valid=True,
                    raw_payload=it
                )
                db.add(evt)
                total_events_ingested += 1

                if epc not in discovered_epcs:
                    discovered_epcs[epc] = {"ant": ant, "rssi": rssi_dbm, "ts": ts}
                else:
                    discovered_epcs[epc]["ant"] = ant
                    discovered_epcs[epc]["ts"] = ts
            db.commit()
            print(f"Ingested {total_events_ingested} real physical events from live gateway latest endpoint.")
    except Exception as e:
        print(f"Live gateway latest sync note: {e}")

    latest_epcs = set(discovered_epcs.keys())

    # Keep ONLY the latest host API data tags (purge any old/obsolete tags not in latest response)
    if latest_epcs:
        try:
            if settings.DATABASE_URL.startswith("sqlite"):
                db.execute(text("PRAGMA foreign_keys = OFF;"))
            db.query(Discrepancy).filter(~Discrepancy.epc.in_(latest_epcs)).delete(synchronize_session=False)
            db.query(InventoryMovement).filter(~InventoryMovement.epc.in_(latest_epcs)).delete(synchronize_session=False)
            db.query(Inventory).filter(~Inventory.epc.in_(latest_epcs)).delete(synchronize_session=False)
            db.query(WMSInventory).filter(~WMSInventory.epc.in_(latest_epcs)).delete(synchronize_session=False)
            db.query(RFIDTag).filter(~RFIDTag.epc.in_(latest_epcs)).delete(synchronize_session=False)
            db.commit()
            if settings.DATABASE_URL.startswith("sqlite"):
                db.execute(text("PRAGMA foreign_keys = ON;"))
                db.commit()
        except Exception as e:
            db.rollback()
            print(f"Purge note: {e}")

    # Register real physical tags & inventory records strictly from latest host API data.
    # Leave new tags as Unassigned so operators manually assign them to cartons & shelves in WMS Portal.
    registered_tags = 0
    for epc, meta in discovered_epcs.items():
        ant_port = meta["ant"]
        shelf_id = port_shelf_map.get(ant_port, fallback_shelf_id)
        prod = prod_unassigned

        # Serialized RFID Tag mapped to clean master SKU
        tag = db.query(RFIDTag).filter(RFIDTag.epc == epc).first()
        if not tag:
            tag = RFIDTag(
                epc=epc,
                product_id=prod.id,
                status="ACTIVE",
                packaging_class="CARDBOARD" if ant_port == 1 else "PLASTIC",
                assigned_at=meta["ts"]
            )
            db.add(tag)
            db.flush()

        # Real Inventory Item
        inv = db.query(Inventory).filter(Inventory.epc == epc).first()
        if not inv:
            inv = Inventory(
                epc=epc,
                product_id=prod.id,
                expected_location_id=shelf_id,
                observed_location_id=shelf_id,
                status="IN_PLACE",
                confidence=1.0,
                last_observed_at=meta["ts"],
                last_reconciled_at=now
            )
            db.add(inv)
            registered_tags += 1
        else:
            # Preserve user-assigned carton/product and expected shelf; only update live observation
            inv.observed_location_id = shelf_id
            inv.last_observed_at = meta["ts"]

        # WMS Inventory Mirroring
        wms_item = db.query(WMSInventory).filter(WMSInventory.epc == epc).first()
        if not wms_item:
            wms_item = WMSInventory(
                epc=epc,
                sku=prod.sku,
                product_id=prod.id,
                expected_shelf_id=shelf_id,
                quantity=1,
                lot_number="LOT-PHYSICAL-LIVE",
                status="AVAILABLE",
                updated_at=now
            )
            db.add(wms_item)

    db.commit()

    # 4. Run physical reconciliation on the real physical observations
    try:
        import asyncio
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            loop = None

        if loop and loop.is_running():
            loop.create_task(ReconciliationService.reconcile_all(db=db))
        else:
            asyncio.run(ReconciliationService.reconcile_all(db=db))
    except Exception as e:
        print(f"Initial reconciliation note: {e}")

    return registered_tags or db.query(Inventory).count()
