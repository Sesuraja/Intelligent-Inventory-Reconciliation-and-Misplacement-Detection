"""Shared one-shot gateway synchronization helper for cron jobs and HTTP polling."""

import asyncio
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict

from sqlalchemy import func

from app.core.database import SessionLocal
from app.core.logging import logger
from app.models.rfid_event import RFIDEvent
from app.rfid.event_collector import event_collector
from app.rfid.operating_mode import OperatingMode, mode_manager
from app.rfid.reader_manager import reader_manager

_sync_lock = asyncio.Lock()
_last_sync_monotonic = 0.0


def _get_latest_stored_timestamp() -> datetime:
    """Return the most recent RFIDEvent.observed_at (UTC) or 5 minutes ago."""
    db = SessionLocal()
    try:
        latest_ts = db.query(func.max(RFIDEvent.observed_at)).scalar()
        if latest_ts is None:
            return datetime.now(timezone.utc) - timedelta(minutes=5)
        if latest_ts.tzinfo is None:
            latest_ts = latest_ts.replace(tzinfo=timezone.utc)
        return latest_ts
    finally:
        db.close()


async def sync_gateway_once(min_interval_seconds: float = 0.0) -> Dict[str, Any]:
    """
    Fetch latest and unseen history telemetry from the active RFID gateway
    and persist them through event_collector._collect_cycle().
    """
    global _last_sync_monotonic

    mode = mode_manager.current_mode
    if mode == OperatingMode.OFFLINE:
        return {
            "success": True,
            "mode": mode.value,
            "reader_connected": False,
            "synced_observations": 0,
            "skipped": "offline",
        }

    async with _sync_lock:
        now_mono = time.monotonic()
        if min_interval_seconds > 0 and (now_mono - _last_sync_monotonic) < min_interval_seconds:
            adapter = reader_manager.get_active_adapter()
            return {
                "success": True,
                "mode": mode.value,
                "reader_connected": bool(adapter and adapter.is_connected),
                "synced_observations": 0,
                "skipped": "throttled",
            }

        adapter = reader_manager.get_active_adapter()
        if not adapter:
            return {
                "success": False,
                "mode": mode.value,
                "reader_connected": False,
                "synced_observations": 0,
                "error": "No active RFID adapter",
            }

        if mode == OperatingMode.PHYSICAL and not adapter.is_connected:
            connected = await adapter.connect()
            if not connected:
                return {
                    "success": False,
                    "mode": mode.value,
                    "reader_connected": False,
                    "synced_observations": 0,
                    "error": "Could not connect to physical RFID gateway",
                }

        since_ts = _get_latest_stored_timestamp()
        latest_obs = await adapter.poll_observations()

        history_obs = []
        if hasattr(adapter, "fetch_history"):
            all_history = await adapter.fetch_history()
            history_obs = [
                obs for obs in all_history
                if obs.get("observed_at") and obs["observed_at"] > since_ts
            ]

        # Deduplicate unseen history + latest snapshot by (epc, antenna_port, gateway_timestamp)
        combined = []
        seen_keys = set()
        for obs in history_obs + latest_obs:
            raw_payload = obs.get("raw_payload") or {}
            gw_ts = raw_payload.get("gateway_timestamp") or raw_payload.get("timestamp") or ""
            key = (obs.get("epc"), obs.get("antenna_port"), str(gw_ts))
            if key not in seen_keys:
                seen_keys.add(key)
                combined.append(obs)

        _last_sync_monotonic = time.monotonic()

        if not combined:
            return {
                "success": True,
                "mode": mode.value,
                "reader_connected": bool(adapter.is_connected),
                "synced_observations": 0,
            }

        original_poll = adapter.poll_observations

        async def _return_combined():
            return combined

        adapter.poll_observations = _return_combined
        try:
            await event_collector._collect_cycle()
        finally:
            adapter.poll_observations = original_poll

        logger.info(f"Gateway sync completed with {len(combined)} observations.")
        return {
            "success": True,
            "mode": mode.value,
            "reader_connected": bool(adapter.is_connected),
            "synced_observations": len(combined),
        }
