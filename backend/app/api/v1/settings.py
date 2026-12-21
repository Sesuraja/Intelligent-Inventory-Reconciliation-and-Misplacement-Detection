from typing import Dict, Any, Optional
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.system_setting import SystemSetting
from app.models.user import User
from app.api.v1.auth import get_current_user
from app.services.audit_service import audit_service
from app.services.inventory_service import InventoryService
from app.core.config import settings as app_settings

router = APIRouter(prefix="/settings", tags=["Admin System Settings"])

class UpdateSettingRequest(BaseModel):
    category: str
    value: Dict[str, Any]
    description: Optional[str] = None
    admin_user: str = "admin"

DEFAULT_SETTINGS = {
    "thresholds": {
        "discrepancy_score_threshold": 0.75,
        "missing_timeout_seconds": 20.0,
        "minimum_sweep_cycles": 3,
        "rssi_noise_floor_dbm": -80.0
    },
    "abstain_bands": {
        "abstain_lower": 0.45,
        "abstain_upper": 0.75,
        "abstain_state": "uncertain_verify",
        "description": "Band [0.45, 0.75] within which system abstains and requests operator rescan"
    },
    "windows": {
        "aggregation_windows_seconds": [5, 15, 30],
        "default_window_seconds": 15,
        "watermark_lag_seconds": 3.0,
        "reader_heartbeat_timeout_seconds": 15.0
    },
    "retention": {
        "raw_event_retention_days": 30,
        "audit_log_retention_days": 365,
        "dataset_export_retention_days": 90
    },
    "feature_flags": {
        "enable_simulator": app_settings.ENABLE_SIMULATOR,
        "enable_shadow_mode": True,
        "strict_wms_tolerance": False,
        "require_operator_override_reason": True
    },
    "branding": {
        "company_name": "Main Logistics Distribution Facility #4",
        "brand_name": "Inventory AIoT",
        "brand_subtitle": "UHF RFID • AI • Reconciliation",
        "facility_code": "FAC-04",
        "logo_data_url": "",
        "gateway_host": "",
        "gateway_latest_endpoint": "",
        "gateway_history_endpoint": "",
        "polling_interval_ms": 5000
    }
}

@router.get("")
def get_all_settings(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """Retrieves all system configuration categories for this warehouse instance."""
    db_settings = db.query(SystemSetting).order_by(SystemSetting.updated_at.asc()).all()
    out = dict(DEFAULT_SETTINGS)

    for s in db_settings:
        if s.category:
            out[s.category] = s.value

    return out

@router.put("/{category}")
async def update_category_settings(
    category: str,
    body: UpdateSettingRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Updates settings for a specific category (admin only), validates gateway URLs, and logs audit."""
    caller_role = (current_user.role.role_name if current_user and current_user.role else "").lower()
    if "admin" not in caller_role:
        raise HTTPException(status_code=403, detail="Only Administrator can modify system settings")
    if category not in DEFAULT_SETTINGS:
        raise HTTPException(status_code=400, detail=f"Invalid category '{category}'")

    if category == "branding":
        from urllib.parse import urlparse
        for url_key in ("gateway_host", "gateway_latest_endpoint", "gateway_history_endpoint"):
            raw_url = str(body.value.get(url_key) or "").strip()
            if raw_url and (url_key == "gateway_host" or raw_url.startswith("http")):
                parsed = urlparse(raw_url)
                if parsed.scheme not in ("http", "https") or not parsed.hostname:
                    raise HTTPException(status_code=400, detail=f"Invalid URL scheme or host for '{url_key}'")
                host_low = parsed.hostname.lower()
                if host_low in ("169.254.169.254", "metadata.google.internal", "0.0.0.0"):
                    raise HTTPException(status_code=400, detail=f"Disallowed metadata/wildcard host in '{url_key}'")

    setting_key = f"category.{category}"
    setting_row = (
        db.query(SystemSetting)
        .filter((SystemSetting.key == setting_key) | (SystemSetting.category == category))
        .order_by(SystemSetting.updated_at.desc())
        .first()
    )

    old_val = setting_row.value if setting_row else DEFAULT_SETTINGS.get(category)

    if not setting_row:
        setting_row = SystemSetting(
            key=setting_key,
            category=category,
            company_id=None,
            value=body.value,
            description=body.description or f"Settings for {category}",
            last_modified_by=body.admin_user
        )
        db.add(setting_row)
    else:
        setting_row.value = body.value
        setting_row.company_id = None
        setting_row.last_modified_by = body.admin_user
        setting_row.updated_at = datetime.now(timezone.utc)

    db.commit()

    # Immediately refresh active RFID gateway adapter & sync tags/shelves when branding/gateway config changes
    gateway_sync_result = None
    if category == "branding":
        try:
            from app.rfid.reader_manager import reader_manager
            from app.rfid.gateway_sync import sync_gateway_once

            adapter = reader_manager.get_active_adapter()
            if adapter and hasattr(adapter, "_refresh_endpoints_from_db"):
                adapter._refresh_endpoints_from_db()
                if getattr(adapter, "ip_address", ""):
                    from app.models.reader import Reader
                    for r in db.query(Reader).all():
                        r.ip_address = adapter.ip_address
                    db.commit()
                if hasattr(adapter, "connect"):
                    await adapter.connect()
                gateway_sync_result = await sync_gateway_once(min_interval_seconds=0.0)
        except Exception as sync_err:
            gateway_sync_result = {"success": False, "error": str(sync_err)}

    audit_service.log(
        db=db,
        action=f"SETTINGS_UPDATED_{category.upper()}",
        actor=body.admin_user,
        entity="SYSTEM_SETTINGS",
        entity_id=category,
        details={"category": category, "old_value": old_val, "new_value": body.value}
    )

    return {
        "category": category,
        "status": "updated",
        "value": setting_row.value,
        "updated_at": setting_row.updated_at.isoformat(),
        "gateway_sync": gateway_sync_result,
    }


class PurgeDatabaseRequest(BaseModel):
    days: int = 7
    admin_user: str = "admin"


@router.post("/purge-database")
async def purge_old_database_records(
    body: PurgeDatabaseRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Deletes historical telemetry, movements, predictions, logs, and resolved discrepancies
    older than `days` days (1..7+) and commits immediately in real time (Administrator only).
    """
    caller_role = (current_user.role.role_name if current_user and current_user.role else "").lower()
    if "admin" not in caller_role:
        raise HTTPException(status_code=403, detail="Only Administrator can purge database records")
    if body.days < 1 or body.days > 365:
        raise HTTPException(status_code=400, detail="days must be between 1 and 365")

    cutoff = datetime.now(timezone.utc) - timedelta(days=body.days)

    from app.models.rfid_event import RFIDEvent, ObservationWindow
    from app.models.inventory import InventoryMovement, ReconciliationHistory
    from app.models.discrepancy import LocationPrediction, Discrepancy, VerificationLog
    from app.models.ai_model import AIPrediction
    from app.models.audit import AuditLog, SystemEvent
    from app.models.handheld import GroundTruthVerification

    deleted: Dict[str, int] = {}
    deleted["rfid_events"] = db.query(RFIDEvent).filter(RFIDEvent.observed_at < cutoff).delete(synchronize_session=False)
    deleted["observation_windows"] = db.query(ObservationWindow).filter(ObservationWindow.window_end < cutoff).delete(synchronize_session=False)
    deleted["reconciliation_history"] = db.query(ReconciliationHistory).filter(ReconciliationHistory.recorded_at < cutoff).delete(synchronize_session=False)
    deleted["inventory_movements"] = db.query(InventoryMovement).filter(InventoryMovement.timestamp < cutoff).delete(synchronize_session=False)
    deleted["location_predictions"] = db.query(LocationPrediction).filter(LocationPrediction.predicted_at < cutoff).delete(synchronize_session=False)
    deleted["ai_predictions"] = db.query(AIPrediction).filter(AIPrediction.created_at < cutoff).delete(synchronize_session=False)
    deleted["verification_logs"] = db.query(VerificationLog).filter(VerificationLog.timestamp < cutoff).delete(synchronize_session=False)
    deleted["ground_truth_verifications"] = db.query(GroundTruthVerification).filter(GroundTruthVerification.timestamp < cutoff).delete(synchronize_session=False)
    deleted["resolved_discrepancies"] = (
        db.query(Discrepancy)
        .filter(Discrepancy.status == "RESOLVED", Discrepancy.resolved_at.isnot(None), Discrepancy.resolved_at < cutoff)
        .delete(synchronize_session=False)
    )
    deleted["system_events"] = db.query(SystemEvent).filter(SystemEvent.timestamp < cutoff).delete(synchronize_session=False)
    # AuditLog records are immutable compliance logs and are preserved across telemetry purges (S13/F17)

    db.commit()

    if app_settings.DATABASE_URL.startswith("sqlite"):
        try:
            db.execute(text("PRAGMA wal_checkpoint(TRUNCATE)"))
        except Exception:
            pass

    total_deleted = sum(deleted.values())

    audit_service.log(
        db=db,
        action="DATABASE_PURGE_OLDER_THAN_DAYS",
        actor=body.admin_user,
        entity="DATABASE",
        entity_id=f"{body.days}d",
        details={"days": body.days, "cutoff": cutoff.isoformat(), "total_deleted": total_deleted, "deleted": deleted},
    )

    InventoryService.invalidate_cache()
    try:
        from app.realtime.websocket_manager import ws_manager
        await ws_manager.broadcast("inventory-updates", {
            "type": "DATABASE_PURGED",
            "days": body.days,
            "total_deleted": total_deleted,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        })
    except Exception:
        pass

    return {
        "success": True,
        "days": body.days,
        "cutoff": cutoff.isoformat(),
        "total_deleted": total_deleted,
        "deleted": deleted,
    }
