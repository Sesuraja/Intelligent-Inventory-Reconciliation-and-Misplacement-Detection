# System Architecture

## 1. High-Level Overview

The **Intelligent Inventory Reconciliation and Misplacement Detection** platform runs as both a web application (`FastAPI` + `React`) and a standalone Windows desktop application (`PyWebView` + `PyInstaller`).

```
[Live Aperture UHF RFID Gateway (HTTPS)]
    │  /api/v1/gateway/uhfrfid/telemetry/latest & /history
    ▼
[RFID Event Collector] (2s poll, 30s sliding window, 6s reconciliation cycle)
    │
    ├──► [SQLite (WAL Mode) / PostgreSQL (Neon) / SQLAlchemy ORM]
    │
    ├──► [AI & Location Inference Pipeline]
    │       ├── LocationInferenceEngine: Score = 0.50R + 0.30C + 0.20S, ConfidenceGap = Score1 - Score2
    │       ├── ReadReliabilityModel: Lazy-trained Calibrated GradientBoosting + 120s staleness guard
    │       ├── RootCauseModel: 5-class operational root cause + evidence clues
    │       └── P1 Extensions: DemandForecasting & CycleCounting
    │
    └──► [Real-Time Sync & Presentation]
            ├── WebSocket (/ws/rfid-events with JWT token)
            ├── FastAPI Mutation Middleware -> InventoryService.invalidate_cache()
            ├── Same-window app:realtime-sync + BroadcastChannel
            └── React + TypeScript + Tailwind UI (Web & PyWebView Desktop)
```

---

## 2. Backend Layers (`backend/app/`)
- **`core/`**: `config.py` (env settings, `DATABASE_URL` for local SQLite or PostgreSQL/Neon, gateway endpoints, collector thresholds), `database.py` (SQLAlchemy + SQLite WAL pragmas), `security.py` (JWT HS256, bcrypt hashing), `rbac.py`.
- **`rfid/`**: `gateway_adapter.py` (live Aperture HTTP gateway polling & RSSI conversion), `event_validator.py`, `event_normalizer.py`, `event_collector.py` (async polling loop, 30s buffer, observation windows, WebSocket broadcast).
- **`ai/`**: `location_inference.py`, `read_reliability.py`, `root_cause.py`, `feature_engineering.py`, `rules_baseline.py`, `evaluation_engine.py`, `dataset_builder.py`, `demand_forecasting.py`, `cycle_counting.py`.
- **`services/`**: `reconciliation_service.py`, `inventory_service.py`, `verification_service.py`, `audit_service.py`.
- **`api/v1/`**: `auth.py` (login by email or username, admin-only user creation, DB-backed RBAC matrix), `dashboard.py`, `inventory.py`, `locations.py`, `readers.py`, `wms.py`, `exceptions.py`, `handheld.py`, `alerts.py`, `audit.py`, `cycle_counts.py`, `datasets.py`, `events.py`, `reconciliation.py`, `reports.py`, `sessions.py`, `settings.py` (including `POST /settings/purge-database` and single-tenant API Host URL config), `system.py`.

---

## 3. Desktop Packaging (`desktop/`)
- **`launcher.py`**:
  - Sets Windows AppUserModelID and opens the `pywebview` window immediately with a branded HTML loading screen (embedded logo + live `12%–100%` progress bar).
  - Imports `uvicorn` and `app.main` in a background thread and navigates to `http://127.0.0.1:<port>/` once `/api/v1/system/health` responds.
  - Stores writable SQLite data in `%LOCALAPPDATA%\SmartWarehouseAnalytics\inventory_rfid.db` (auto-seeding from bundled `backend/inventory_rfid.db` on first run or if empty/legacy).
- **`SmartWarehouseAnalytics.spec` & `build_windows_exe.bat`**:
  - Builds `frontend/dist`, generates multi-resolution `.ico`/`.png`, and packages `dist\Intelligent Inventory Reconciliation and Misplacement Detection\Intelligent Inventory Reconciliation and Misplacement Detection.exe` (`upx=False` for fast DLL load).
