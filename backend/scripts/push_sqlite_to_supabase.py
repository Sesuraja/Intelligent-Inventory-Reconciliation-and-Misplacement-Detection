#!/usr/bin/env python3
"""
Push local SQLite database (backend/inventory_rfid.db) to Supabase PostgreSQL.

Keeps all master/operational tables in full and caps huge telemetry logs
(observation_windows, rfid_events, reconciliation_history) to the most recent
rows by default so remote pushes complete in seconds without locking live apps.
"""

import argparse
import os
import sys
from sqlalchemy import Integer, create_engine, desc, inspect, text
from sqlalchemy.dialects.postgresql import insert as pg_insert

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.core.database import Base  # noqa: E402
import app.models  # noqa: E402, F401

TELEMETRY_TABLES = {"observation_windows", "rfid_events", "reconciliation_history"}


def normalize_postgres_url(url: str) -> str:
    if url.startswith("postgres://"):
        return url.replace("postgres://", "postgresql+psycopg://", 1)
    if url.startswith("postgresql://") and "+psycopg" not in url:
        return url.replace("postgresql://", "postgresql+psycopg://", 1)
    return url


def push_database(sqlite_path: str, target_url: str, truncate: bool = True, max_telemetry_rows: int = 500) -> None:
    if not os.path.exists(sqlite_path):
        raise FileNotFoundError(f"SQLite database not found: {sqlite_path}")

    pg_url = normalize_postgres_url(target_url)
    src_engine = create_engine(f"sqlite:///{sqlite_path}")
    dst_engine = create_engine(pg_url)

    print("Creating schema on target database...", flush=True)
    Base.metadata.create_all(bind=dst_engine)

    # Add any columns present in current models that don't yet exist on older target tables
    inspector = inspect(dst_engine)
    for table in Base.metadata.sorted_tables:
        existing_cols = {c["name"] for c in inspector.get_columns(table.name)}
        for col in table.columns:
            if col.name not in existing_cols:
                col_type = col.type.compile(dialect=dst_engine.dialect)
                with dst_engine.begin() as dst_conn:
                    dst_conn.execute(text("SET LOCAL lock_timeout = '5s'"))
                    dst_conn.execute(
                        text(f'ALTER TABLE "{table.name}" ADD COLUMN IF NOT EXISTS "{col.name}" {col_type}')
                    )
                print(f"  Added missing column {table.name}.{col.name} ({col_type})", flush=True)

    tables = Base.metadata.sorted_tables
    if truncate and tables:
        table_names = ", ".join(f'"{t.name}"' for t in reversed(tables))
        with dst_engine.begin() as dst_conn:
            dst_conn.execute(text("SET LOCAL lock_timeout = '10s'"))
            dst_conn.execute(text(f"TRUNCATE TABLE {table_names} RESTART IDENTITY CASCADE"))
        print("Cleared target tables.", flush=True)

    with src_engine.connect() as src_conn:
        valid_discrepancy_ids = {
            r[0] for r in src_conn.execute(text("SELECT id FROM discrepancies")).fetchall()
        }
        for table in tables:
            stmt = table.select()
            if max_telemetry_rows > 0 and table.name in TELEMETRY_TABLES and "id" in table.c:
                stmt = stmt.order_by(desc(table.c.id)).limit(max_telemetry_rows)
            rows = src_conn.execute(stmt).mappings().all()
            if not rows:
                continue
            if max_telemetry_rows > 0 and table.name in TELEMETRY_TABLES and "id" in table.c:
                rows = list(reversed(rows))

            row_dicts = [dict(r) for r in rows]
            if table.name == "ai_predictions":
                row_dicts = [r for r in row_dicts if r.get("discrepancy_id") in valid_discrepancy_ids]
                if not row_dicts:
                    continue
            with dst_engine.begin() as dst_conn:
                for i in range(0, len(row_dicts), 1000):
                    stmt_ins = pg_insert(table).values(row_dicts[i : i + 1000]).on_conflict_do_nothing()
                    dst_conn.execute(stmt_ins)
                if "id" in table.c and isinstance(table.c["id"].type, Integer):
                    dst_conn.execute(
                        text(
                            f"SELECT setval(pg_get_serial_sequence('\"{table.name}\"', 'id'), "
                            f"COALESCE((SELECT MAX(id) FROM \"{table.name}\"), 1), true) "
                            f"WHERE pg_get_serial_sequence('\"{table.name}\"', 'id') IS NOT NULL"
                        )
                    )
            print(f"  Synced {len(rows):>5} row(s) -> {table.name}", flush=True)

    print("Database push to Supabase completed successfully.", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Push local SQLite DB to Supabase PostgreSQL")
    parser.add_argument(
        "--sqlite-path",
        default=os.path.join(BACKEND_DIR, "inventory_rfid.db"),
        help="Path to source SQLite DB (default: backend/inventory_rfid.db)",
    )
    parser.add_argument(
        "--target-url",
        default=os.environ.get("SUPABASE_DATABASE_URL") or os.environ.get("DATABASE_URL", ""),
        help="Target Supabase PostgreSQL connection URL",
    )
    parser.add_argument("--truncate", action="store_true", help="Truncate target tables before inserting (requires exclusive lock)")
    parser.add_argument("--max-telemetry-rows", type=int, default=500, help="Max recent rows for huge telemetry tables (0 = all)")
    args = parser.parse_args()

    if not args.target_url or args.target_url.startswith("sqlite"):
        print("Error: Provide a PostgreSQL/Supabase URL via --target-url or SUPABASE_DATABASE_URL.", file=sys.stderr)
        sys.exit(1)

    push_database(
        args.sqlite_path,
        args.target_url,
        truncate=args.truncate,
        max_telemetry_rows=args.max_telemetry_rows,
    )


if __name__ == "__main__":
    main()
