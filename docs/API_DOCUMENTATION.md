# REST & WebSocket API Documentation

Base URL: `/api/v1` (JWT Bearer authentication required when `REQUIRE_AUTH=true`).

---

## 1. Authentication & RBAC (`/api/v1/auth`)
- **`POST /auth/login`**: OAuth2 password form (`username` accepts **email or username**). Returns JWT `access_token` and user profile.
- **`POST /auth/refresh`** / **`POST /auth/logout`** / **`GET /auth/me`**
- **`GET /auth/users`**: Lists registered users with verification & audit activity counts.
- **`POST /auth/users`**: Creates a new user account (**Administrator role only**; non-admin roles return `403`).
- **`PUT /auth/users/{user_id}`** / **`DELETE /auth/users/{user_id}`**
- **`GET /auth/roles`** / **`POST /auth/roles`**
- **`GET /auth/permissions`** / **`PUT /auth/permissions`**: Database-persisted Role-Based Navigation & Feature Access Matrix (`dashboard`, `wms`, `inventory`, `monitoring`, `exceptions`, `history`, `reports`, `settings`, `users`).

---

## 2. Dashboard & Monitoring
- **`GET /dashboard/summary`**: Returns KPIs, `status_distribution`, `shelf_distribution`, `discrepancy_trends` (hourly timeline calculated from history), `scanning_activity`, and `recent_events`. Automatically invalidated on any `POST`/`PUT`/`PATCH`/`DELETE` mutation and reconciliation cycle.
- **`GET /system/health`** / **`GET /system/mode`** / **`POST /system/mode`**
- **`WebSocket /ws/rfid-events?token=<JWT>`**: Streams `RFID_OBSERVATIONS`, `RECONCILIATION_COMPLETED`, `DATABASE_PURGED`, and system status updates.

---

## 3. Inventory, Locations, Readers & WMS
- **`GET /inventory`**, **`GET/POST/PUT/DELETE /inventory/products`**, **`GET/POST /inventory/tags`**, **`POST /inventory/tags/{epc}/retire`**
- **`GET/POST/PUT/DELETE /locations/shelves`**, **`GET /locations`**
- **`GET /readers`**, **`GET/POST/PUT/DELETE /readers/antennas`** (assigns `ANT-01` / `ANT-02` ports to shelves)
- **`GET /wms/inventory`**, **`POST /wms/transactions`**, **`POST /wms/transactions/{id}/reverse`**

---

## 4. Reconciliation, Exceptions, Ground Truth & Alerts
- **`POST /reconciliation/run`** / **`GET /reconciliation/status`**: Runs `ReconciliationService.reconcile_all()` (loads last 30s `RFIDEvent` rows if `recent_events` not supplied).
- **`GET /exceptions`**, **`POST /exceptions/{id}/verify`**, **`POST /exceptions/{id}/override`**
- **`GET /handheld/verifications`**, **`POST /handheld/verify`**, **`POST /handheld/batch-sync`**
- **`GET /alerts`**, **`POST /alerts/{id}/acknowledge`**, **`POST /alerts/{id}/snooze`**, **`POST /alerts/{id}/resolve`**

---

## 5. Reports, Settings & Database Retention
- **`GET /reports/reconciliation`**, **`GET /reports/history`**, **`GET /reports/accuracy`**, **`GET /reports/test-report`**
- **`GET /reports/export/{report_type}?format=csv|xlsx|json`**: Exports live filtered data with current branding metadata (PDF export is generated client-side using the active UI theme).
- **`GET /settings`** / **`PUT /settings/{category}`**: Persists gateway/API Host URL, polling interval, UI theme/font/graph colors, and voice/alarm alert settings.
- **`POST /settings/purge-database`**: Accepts `{"days": 1..7, "admin_user": "..."}`. Deletes historical telemetry, observation windows, reconciliation history, movements, predictions, logs, and resolved discrepancies older than `days`, runs `PRAGMA wal_checkpoint(TRUNCATE)` on SQLite, invalidates cache, and broadcasts `DATABASE_PURGED`.
