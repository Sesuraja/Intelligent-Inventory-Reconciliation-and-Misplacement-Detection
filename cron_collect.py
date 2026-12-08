#!/usr/bin/env python3
"""
One-shot RFID Gateway Collection Script for cPanel Cron Jobs.

Upload to /home/muhycjrz/d1-aiot/cron_collect.py and schedule in cPanel -> Cron Jobs:
    /home/muhycjrz/virtualenv/d1-aiot/3.12/bin/python /home/muhycjrz/d1-aiot/cron_collect.py >> /home/muhycjrz/d1-aiot/cron.log 2>&1
"""

import asyncio
import os
import sys

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")
os.environ.setdefault("OMP_NUM_THREADS", "1")

PROJECT_ROOT = os.path.dirname(os.path.abspath(__file__))
BACKEND_DIR = os.path.join(PROJECT_ROOT, "backend")

if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

os.chdir(BACKEND_DIR)

from app.core.database import engine
from app.rfid.gateway_sync import sync_gateway_once
from app.seed_data import seed_database


async def run_once() -> None:
    seed_database()
    await sync_gateway_once(min_interval_seconds=0.0)


def main() -> None:
    try:
        asyncio.run(run_once())
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
