# Test Plan & Verification Suite

## 1. Isolated Test Environment (`backend/tests/conftest.py`)
All `pytest` runs set `REQUIRE_AUTH="false"` and isolate `DATABASE_URL` to a temporary SQLite database (`rfid_pytest_isolated.db` in the OS temp directory) seeded by `_init_isolated_test_db`, ensuring `backend/inventory_rfid.db` is never polluted with test/dummy data.

## 2. Automated Test Suites (`backend/tests/`)
Run all **90** backend tests:
```powershell
$env:PYTHONPATH='backend'; python -m pytest backend/tests
```
Coverage includes:
- `test_antenna_ai_and_security.py` (10 tests): Weighted Antenna Scoring (`0.50R + 0.30C + 0.20S`), `ConfidenceGap`, cross-reading `AMBIGUOUS` vs `MISPLACED`, antenna outage `POSSIBLE_UNREAD`, root-cause explanations, JWT/bcrypt security.
- `test_api_endpoints.py` (16 tests): Auth, dashboard, products/tags, locations/shelves, readers/antennas, reconciliation, exceptions, reports, settings, users.
- `test_baseline_and_abstain.py` (10 tests): Wilson 95% CI, deterministic baseline, abstain band `[0.45, 0.75]`.
- `test_dataset_builder_and_evaluation.py` (5 tests): Leakage checks, held-out evaluation, ECE, per-shelf metrics.
- `test_device_and_socket_security.py` (8 tests): Device auth, HMAC replay protection, hash-chained audit logs, WebSocket RBAC.
- `test_handheld_and_wms.py` (10 tests): Handheld sessions, ground-truth overrides, WMS lifecycle, reversals, tag retirement.
- `test_llrp_and_modes.py` (6 tests): LLRP codec, operating modes, normalizer tagging.
- `test_model_governance_and_states.py` (4 tests): Registry metadata, candidate promotion, decoupled states.
- `test_product_workflows.py` (7 tests): Alerts lifecycle, cycle counting, settings & audit, safe overrides, dated test reports.
- `test_rfid_system.py` (8 tests): Event validator/normalizer, gateway adapter, location inference, reliability, dashboard summary.
- `test_sessions_and_pipeline.py` (6 tests): Session lifecycle, ground-truth rules, ZIP export, aggregation windows.

## 3. Frontend & Desktop Build Verification
```bash
cd frontend && npm run build   # TypeScript check (tsc -b) + Vite production bundle
cmd /c build_windows_exe.bat   # Full React + PyInstaller .exe package verification
```
