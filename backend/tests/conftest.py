import os
import tempfile

os.environ["OPENBLAS_NUM_THREADS"] = "1"
os.environ["MKL_NUM_THREADS"] = "1"
os.environ["OMP_NUM_THREADS"] = "1"
os.environ["NUMEXPR_NUM_THREADS"] = "1"
os.environ["REQUIRE_AUTH"] = "false"

# Isolate pytest runs from the production/local inventory_rfid.db
_test_db_path = os.path.join(tempfile.gettempdir(), "rfid_pytest_isolated.db")
if os.path.exists(_test_db_path):
    try:
        os.remove(_test_db_path)
    except OSError:
        pass
os.environ["DATABASE_URL"] = f"sqlite:///{_test_db_path}"

import pytest


@pytest.fixture(scope="session", autouse=True)
def _init_isolated_test_db():
    """Initialize and seed minimal fixtures in the isolated temp SQLite test DB."""
    from app.seed_data import seed_database
    from app.core.database import SessionLocal
    from app.core.security import get_password_hash
    from app.models.user import User, Role
    from app.models.location import Warehouse, Zone, Shelf
    from app.models.reader import Reader, Antenna
    from app.models.product import Product
    from app.models.rfid_tag import RFIDTag
    from app.models.inventory import Inventory
    from app.models.discrepancy import Discrepancy
    from app.models.handheld import GroundTruthVerification
    from datetime import datetime, timedelta, timezone

    seed_database()
    db = SessionLocal()
    try:
        admin_role = db.query(Role).filter(Role.role_name == "admin").first()
        if not admin_role:
            admin_role = Role(role_name="admin", description="Administrator")
            db.add(admin_role)
            db.flush()

        if not db.query(User).first():
            db.add(User(
                name="Test Admin",
                email="test@warehouse.local",
                password_hash=get_password_hash("TestPass123!"),
                role_id=admin_role.id,
            ))
            db.add(User(
                name="Sarah Jenkins",
                email="operator@warehouse.local",
                password_hash=get_password_hash("TestPass123!"),
                role_id=admin_role.id,
            ))

        wh = db.query(Warehouse).first()
        if not wh:
            wh = Warehouse(name="Test Warehouse", code="WH-TEST")
            db.add(wh)
            db.flush()

        zone = db.query(Zone).first()
        if not zone:
            zone = Zone(warehouse_id=wh.id, name="Zone A", code="ZONE-A")
            db.add(zone)
            db.flush()

        shelves = []
        for code, x, y in [("SHELF_A", 0.0, 0.0), ("SHELF_B", 2.0, 0.0), ("SHELF_C", 4.0, 0.0), ("SHELF_D", 6.0, 0.0)]:
            s = db.query(Shelf).filter(Shelf.shelf_code == code).first()
            if not s:
                s = Shelf(zone_id=zone.id, shelf_code=code, name=code, coord_x=x, coord_y=y)
                db.add(s)
                db.flush()
            shelves.append(s)

        reader = db.query(Reader).first()
        if not reader:
            reader = Reader(reader_code="READER_TEST_01", name="Test Reader", status="ONLINE")
            db.add(reader)
            db.flush()
            for idx, s in enumerate(shelves[:2], start=1):
                db.add(Antenna(reader_id=reader.id, antenna_code=f"ANT-TEST-{idx:02d}", port_number=idx, shelf_id=s.id))

        prod = db.query(Product).first()
        if not prod:
            prod = Product(sku="TEST-SKU-001", name="Test Product", category="Electronics", unit_cost=100.0)
            db.add(prod)
            db.flush()

        tag = db.query(RFIDTag).first()
        if not tag:
            tag = RFIDTag(epc="E28000000000000000000001", product_id=prod.id, status="ACTIVE")
            db.add(tag)
            db.flush()

        if not db.query(Inventory).first():
            db.add(Inventory(
                epc=tag.epc,
                product_id=prod.id,
                expected_location_id=shelves[0].id,
                observed_location_id=shelves[0].id,
                status="IN_PLACE",
                confidence=0.95,
            ))

        if not db.query(Discrepancy).first():
            now = datetime.now(timezone.utc)
            db.add(Discrepancy(
                epc=tag.epc,
                discrepancy_type="MISPLACED",
                expected_location_id=shelves[0].id,
                observed_location_id=shelves[1].id,
                confidence=0.88,
                root_cause="PHYSICAL_RELOCATION",
                status="NEW",
                predicted_state="likely_absent_or_misplaced",
                workflow_status="new",
                created_at=now - timedelta(minutes=15),
            ))
            db.add(Discrepancy(
                epc=tag.epc,
                discrepancy_type="MISPLACED",
                expected_location_id=shelves[0].id,
                observed_location_id=shelves[1].id,
                confidence=0.91,
                root_cause="PHYSICAL_RELOCATION",
                status="RESOLVED",
                predicted_state="likely_absent_or_misplaced",
                workflow_status="resolved",
                created_at=now - timedelta(minutes=10),
                resolved_at=now - timedelta(minutes=5),
            ))

        if not db.query(GroundTruthVerification).first():
            db.add(GroundTruthVerification(
                epc=tag.epc,
                expected_location_id=shelves[0].id,
                ai_predicted_location_id=shelves[1].id,
                handheld_verified_location_id=shelves[1].id,
                verification_status="CONFIRMED_MISPLACED",
                verified_by="Sarah Jenkins",
            ))

        db.commit()
    finally:
        db.close()
