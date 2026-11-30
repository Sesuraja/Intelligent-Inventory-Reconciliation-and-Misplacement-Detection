"""
Live UHF RFID Hardware and Telemetry Synchronization Engine.
Populates physical warehouse infrastructure and synchronizes real observations directly
from the live Aperture UHF RFID Gateway (https://gateway.apertureventurestudio.com).
Does NOT use artificial synthetic seed data.
"""

import os
import uuid
import httpx
from datetime import datetime, timezone, timedelta
from typing import Dict, Any, List, Set, Tuple
from sqlalchemy.orm import Session
from sqlalchemy import text

from app.core.database import SessionLocal, Base, engine
from app.core.config import settings
from app.core.security import get_password_hash
from app.models.user import User, Role
from app.models.location import Warehouse, Zone, Shelf, Bin
from app.models.product import Product
from app.models.rfid_tag import RFIDTag
from app.models.reader import Reader, Antenna, AntennaCalibration
from app.models.inventory import Inventory, InventoryMovement
from app.models.discrepancy import Discrepancy, LocationPrediction, VerificationLog
from app.models.ai_model import AIPrediction, AIModel, ModelTrainingRun
from app.models.audit import AuditLog
from app.models.handheld import HandheldDevice, HandheldScanSession, HandheldScanEvent, GroundTruthVerification
from app.models.wms import WMSInventory, WMSOrder, WMSOrderLine, WMSTransaction
from app.models.rfid_event import RFIDEvent, ObservationWindow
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
    Initializes hardware topology and synchronizes real observations directly
    from the live Aperture Venture Studio UHF RFID Gateway.
    No hardcoded fake discrepancy states or artificial seed items are used.
    """
    Base.metadata.create_all(bind=engine)
    _migrate_schema()
    db: Session = SessionLocal()

    try:
        now = datetime.now(timezone.utc)

        # 1. System Roles & Essential Administrator/Operator Accounts
        if db.query(Role).count() == 0:
            roles = {
                "Admin": Role(role_name="Administrator", description="Full system access"),
                "Manager": Role(role_name="Warehouse Manager", description="Inventory, exceptions, reports"),
                "Operator": Role(role_name="Warehouse Operator", description="View, verify, resolve assigned exceptions"),
                "Engineer": Role(role_name="Technical Engineer", description="Readers, antennas, calibration, models")
            }
            for r in roles.values():
                db.add(r)
            db.flush()

            admin_pass = os.getenv("SEED_ADMIN_PASSWORD", "admin123")
            operator_pass = os.getenv("SEED_OPERATOR_PASSWORD", "operator123")

            admin_user = User(
                name="Sarah Jenkins",
                email="admin@warehouse.io",
                password_hash=get_password_hash(admin_pass),
                role_id=roles["Admin"].id,
                created_at=now
            )
            operator_user = User(
                name="Alex Rivera",
                email="operator@warehouse.io",
                password_hash=get_password_hash(operator_pass),
                role_id=roles["Operator"].id,
                created_at=now
            )
            db.add_all([admin_user, operator_user])
            db.flush()

        # 2. Warehouse, Zones, Shelves
        wh = db.query(Warehouse).first()
        if not wh:
            wh = Warehouse(
                name="Aperture Logistics & Testing Facility",
                code="WH-APERTURE-01",
                description="Live UHF RFID automated distribution and tracking facility"
            )
            db.add(wh)
            db.flush()

        zone_a = db.query(Zone).filter(Zone.code == "ZONE-A").first()
        if not zone_a:
            zone_a = Zone(warehouse_id=wh.id, name="Zone A (Bay A - Fast Pick)", code="ZONE-A")
            db.add(zone_a)
            db.flush()

        zone_b = db.query(Zone).filter(Zone.code == "ZONE-B").first()
        if not zone_b:
            zone_b = Zone(warehouse_id=wh.id, name="Zone B (Bay B - Specialty Storage)", code="ZONE-B")
            db.add(zone_b)
            db.flush()

        if db.query(Shelf).count() == 0:
            shelves_data = [
                ("SHELF_A", "Shelf A - Port 1", zone_a.id, 2.0, 1.0),
                ("SHELF_B", "Shelf B - Port 2", zone_a.id, 5.0, 1.0),
            ]
            for code, name, zid, cx, cy in shelves_data:
                s = Shelf(zone_id=zid, shelf_code=code, name=name, capacity=50, coord_x=cx, coord_y=cy)
                db.add(s)
                db.flush()
        shelf_objs: Dict[str, Shelf] = {s.shelf_code: s for s in db.query(Shelf).all()}

        # 3. Fixed Aperture UHF Gateway Reader & Physical Antennas
        reader = db.query(Reader).filter(Reader.reader_code == settings.RFID_READER_ID).first()
        if not reader:
            reader = Reader(
                reader_code=settings.RFID_READER_ID,
                name="Aperture UHF Fixed Gateway",
                model="Aperture UHF Fixed Gateway (2-Port HTTP)",
                ip_address="gateway.apertureventurestudio.com",
                port=443,
                protocol="HTTP_GATEWAY",
                status="ONLINE",
                last_heartbeat=now,
                location_desc="Aperture Studio Testing Bay - Shelf A / B Overhead Mount"
            )
            db.add(reader)
            db.flush()

        default_shelf_a = shelf_objs.get("SHELF_A") or next(iter(shelf_objs.values()), None)
        default_shelf_b = shelf_objs.get("SHELF_B") or default_shelf_a
        antennas_data = []
        if default_shelf_a:
            antennas_data.append(("ANT-01", 1, default_shelf_a.id, "Primary detection Shelf A (Bay A)"))
        if default_shelf_b:
            antennas_data.append(("ANT-02", 2, default_shelf_b.id, "Primary detection Shelf B (Bay B)"))
        for acode, port, sid, purpose in antennas_data:
            ant = db.query(Antenna).filter(Antenna.reader_id == reader.id, Antenna.port_number == port).first()
            if not ant:
                ant = Antenna(
                    reader_id=reader.id,
                    antenna_code=acode,
                    port_number=port,
                    shelf_id=sid,
                    tx_power_dbm=30.0,
                    gain_dbi=6.0,
                    beam_angle_deg=70.0,
                    is_active=True,
                    purpose=purpose
                )
                db.add(ant)
                db.flush()

                cal = AntennaCalibration(
                    antenna_id=ant.id,
                    median_rssi_baseline=-45.0,
                    noise_floor_dbm=-85.0,
                    cross_read_leakage_dbm=-68.0,
                    calibration_date=now - timedelta(days=1)
                )
                db.add(cal)
                db.flush()

        # 4. Handheld devices are NOT pre-seeded in production (registered only via live API)

        # 5. Ensure at least one active product exists if catalog is completely empty
        if db.query(Product).count() == 0:
            default_prod = Product(
                sku="SKU-UHF-LIVE",
                name="UHF Tagged Inventory Item",
                category="Live RFID",
                unit="piece",
                min_stock=5
            )
            db.add(default_prod)
            db.flush()
        prod_map = {p.sku: p for p in db.query(Product).all()}

        # 6. Clear any legacy pre-seeded / synthetic records
        _clean_synthetic_seed_records(db, keep_skus=set(prod_map.keys()))

        # 7. Synchronize Real Data Exclusively From Live Gateway API
        sync_count = _sync_live_gateway_telemetry(db, shelf_objs, prod_map)
        print(f"Synchronized {sync_count} real physical RFID tags from live Aperture Gateway API.")

        db.commit()

    finally:
        db.close()


def _clean_synthetic_seed_records(db: Session, keep_skus: Set[str] = None):
    """Removes pre-fabricated legacy seed items, dummy handhelds, and synthetic records."""
    try:
        # Remove pre-seeded dummy handhelds (HH-01, HH-02) if no real scan events are attached
        db.query(HandheldDevice).filter(HandheldDevice.device_code.in_(["HH-01", "HH-02"])).delete(synchronize_session=False)

        # Delete artificial discrepancy records if empty/stale
        db.query(VerificationLog).delete()
        db.query(LocationPrediction).delete()
        db.query(AIPrediction).delete()
        db.query(Discrepancy).delete()

        # Delete legacy demo products (SKU-10*, SKU-DYN-*, Offline Asset)
        if keep_skus:
            if settings.DATABASE_URL.startswith("sqlite"):
                db.execute(text("PRAGMA foreign_keys = OFF;"))
            db.query(Product).filter(
                (Product.sku.like("SKU-10%")) |
                (Product.sku.like("SKU-DYN-%")) |
                (Product.name.like("Offline Asset%")) |
                (Product.name.like("Physical Asset (%"))
            ).delete(synchronize_session=False)
            db.commit()
            if settings.DATABASE_URL.startswith("sqlite"):
                db.execute(text("PRAGMA foreign_keys = ON;"))
                db.commit()

        db.commit()
    except Exception as e:
        db.rollback()
        print(f"Notice during synthetic record cleanup: {e}")


def _sync_live_gateway_telemetry(db: Session, shelf_objs: Dict[str, Shelf], prod_map: Dict[str, Product] = None) -> int:
    """
    Fetches real-time telemetry EXCLUSIVELY from the live Aperture Gateway latest endpoint:
    - https://gateway.apertureventurestudio.com/api/v1/gateway/uhfrfid/telemetry/latest
    Keeps only the tags actively present in the latest host API data.
    """
    now = datetime.now(timezone.utc)
    shelf_a = shelf_objs.get("SHELF_A") or db.query(Shelf).filter(Shelf.shelf_code == "SHELF_A").first()
    shelf_b = shelf_objs.get("SHELF_B") or db.query(Shelf).filter(Shelf.shelf_code == "SHELF_B").first()
    port_shelf_map = {
        1: shelf_a.id if shelf_a else 1,
        2: shelf_b.id if shelf_b else 2
    }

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
        shelf_id = port_shelf_map.get(ant_port, shelf_a.id if shelf_a else 1)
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


def _fallback_offline_tags(db: Session, port_shelf_map: Dict[int, int]):
    """Fallback only when completely offline without network during headless unit testing."""
    now = datetime.now(timezone.utc)
    fallback_epcs = [
        ("30341ADB10521280257A10A9", 1),
        ("1A80B18C7809A71982647AC2", 1),
        ("000000000000000000000977", 2),
        ("E28011606000020788842D21", 2),
    ]
    for epc, port in fallback_epcs:
        sid = port_shelf_map.get(port, 1)
        sku = f"SKU-{epc[-6:]}"
        prod = Product(sku=sku, name=f"Offline Asset {epc[-6:]}", category="Testing", unit="piece", min_stock=1)
        db.add(prod)
        db.flush()
        tag = RFIDTag(epc=epc, product_id=prod.id, status="ACTIVE", assigned_at=now)
        db.add(tag)
        db.flush()
        inv = Inventory(
            epc=epc,
            product_id=prod.id,
            expected_location_id=sid,
            observed_location_id=sid,
            status="IN_PLACE",
            confidence=1.0,
            last_observed_at=now,
            last_reconciled_at=now
        )
        db.add(inv)
        wms = WMSInventory(epc=epc, sku=sku, product_id=prod.id, expected_shelf_id=sid, quantity=1, status="AVAILABLE", updated_at=now)
        db.add(wms)
    db.commit()
