#!/usr/bin/env python3
"""Simple keep-alive script to ping the Render service every 14 minutes."""

import os
import sys
import time
import urllib.request

INTERVAL_SECONDS = 14 * 60  # 14 minutes
DEFAULT_PATH = "/api/v1/system/health"

DEFAULT_URL = "https://intelligent-inventory-reconciliation-and.onrender.com"

base_url = sys.argv[1] if len(sys.argv) > 1 else os.getenv("RENDER_EXTERNAL_URL", DEFAULT_URL)
target_url = base_url if base_url.endswith(DEFAULT_PATH) else f"{base_url.rstrip('/')}{DEFAULT_PATH}"

print(f"Keep-alive started: pinging {target_url} every 14 minutes.")

while True:
    try:
        with urllib.request.urlopen(target_url, timeout=10) as res:
            print(f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] Ping {res.status} OK")
    except Exception as exc:
        print(f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] Ping failed: {exc}")
    time.sleep(INTERVAL_SECONDS)
