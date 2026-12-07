#!/usr/bin/env python3
"""
Push local SQLite database (backend/inventory_rfid.db) to Supabase PostgreSQL.

Usage:
    python backend/scripts/push_sqlite_to_supabase.py --target-url "postgresql+psycopg://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres"
"""

import argparse
import os
import sys
from sqlalchemy import create_engine, text

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.core.database import Base  # noqa: E402
import app.models  # noqa: E402, F401


def normalize_postgres_url(url: str) -> str:
    if url.startswith("postgres://"):
        return url.replace("postgres://", "postgresql+psycopg://", 1)
    if url.startswith("postgresql://") and "+psycopg" not in url:
        return url.replace("postgresql://", "postgresql+psycopg://", 1)
    return url


def push_database(sqlite_path: str, target_url: str, truncate: bool = True) -> None:
    if not os.path.exists(sqlite_path):
        raise FileNotFoundError(f"SQLite database not found: {sqlite_path}")

    pg_url = normalize_postgres_url(target_url)
    src_engine = create_engine(f"sqlite:///{sqlite_path}")
    dst_engine = create_engine(pg_url)

    print(f"Creating schema on target database...")
    Base.metadata.create_all(bind=dst_engine)

    tables = Base.metadata.sorted_tables
    with src_engine.connect() as src_conn, dst_engine.begin() as dst_conn:
        if truncate:
            table_names = ", ".join(f'"{t.name}"' for t in reversed(tables))
            if table_names:
                dst_conn.execute(text(f"TRUNCATE TABLE {table_names} RESTART IDENTITY CASCADE"))

        for table in tables:
            rows = src_conn.execute(table.select()).mappings().all()
            if not rows:
                continue
            dst_conn.execute(table.insert(), [dict(r) for r in rows])
            print(f"  Copied {len(rows):>5} row(s) -> {table.name}")

            if "id" in table.c:
                dst_conn.execute(
                    text(
                        f"SELECT setval(pg_get_serial_sequence('\"{table.name}\"', 'id'), "
                        f"COALESCE((SELECT MAX(id) FROM \"{table.name}\"), 1), true)"
                    )
                )

    print("Database push to Supabase completed successfully.")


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
    parser.add_argument("--no-truncate", action="store_true", help="Do not truncate target tables before inserting")
    args = parser.parse_args()

    if not args.target_url or args.target_url.startswith("sqlite"):
        print("Error: Provide a PostgreSQL/Supabase URL via --target-url or SUPABASE_DATABASE_URL.", file=sys.stderr)
        sys.exit(1)

    push_database(args.sqlite_path, args.target_url, truncate=not args.no_truncate)


if __name__ == "__main__":
    main()
