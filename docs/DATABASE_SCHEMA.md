# Database Schema Documentation

Primary storage supports **SQLite with WAL mode** (`PRAGMA journal_mode=WAL`, `PRAGMA foreign_keys=ON`, `PRAGMA busy_timeout=5000`) for local/desktop runs and **PostgreSQL (Neon)** via `DATABASE_URL` for cloud deployments, managed via SQLAlchemy ORM (`backend/app/models/`).

## Core Tables

| Table | Purpose | Key Columns |
|---|---|---|
| `roles` | RBAC roles | `id`, `role_name`, `description` |
| `role_permissions` | Persisted nav matrix | `role_id`, `module_key`, `allowed` |
| `users` | System accounts | `id`, `name`, `email`, `password_hash`, `role_id` |
| `warehouses`, `zones`, `shelves`, `bins` | Spatial hierarchy | `shelf_code` (`SHELF_A`, `SHELF_B`), `capacity`, `coord_x`, `coord_y` |
| `readers`, `antennas`, `antenna_calibrations` | Hardware & port-to-shelf map | `reader_code`, `port_number`, `shelf_id`, `median_rssi_baseline`, `noise_floor_dbm`, `cross_read_leakage_dbm` |
| `products` | SKU master | `id`, `sku`, `name`, `category`, `unit_cost`, `min_stock` |
| `rfid_tags` | Serialized EPC registry | `epc`, `product_id`, `status`, `packaging_class`, `pallet_id`, `carton_id` |
| `inventory` | Current reconciled state | `epc`, `product_id`, `expected_location_id`, `observed_location_id`, `status`, `confidence`, `last_observed_at`, `last_reconciled_at` |
| `wms_inventory`, `wms_transactions` | Authoritative WMS stock & orders | `epc`, `expected_shelf_id`, `transaction_type`, `approval_status`, `is_reversed` |
| `rfid_events` | Normalized telemetry | `event_id`, `epc`, `reader_id`, `antenna_id`, `rssi_dbm`, `observed_at`, `raw_payload` |
| `observation_windows` | Sliding window aggregates | `epc`, `window_start`, `window_end`, `features`, `primary_antenna_id`, `total_read_count`, `median_rssi` |
| `reconciliation_history` | 7-day rolling ledger | `epc`, `sku`, `product_name`, `expected_shelf`, `observed_shelf`, `status`, `confidence`, `recorded_at` |
| `discrepancies` | Active & resolved exceptions | `epc`, `discrepancy_type`, `expected_location_id`, `observed_location_id`, `confidence`, `root_cause`, `status`, `resolved_at` |
| `verification_logs`, `ground_truth_verifications` | Physical audit trail | `epc`, `verification_status`/`verification_result`, `handheld_verified_location_id`, `verified_by`, `timestamp` |
| `audit_logs`, `system_events` | Tamper-evident logs | `action`, `actor`, `entity`, `details`, `timestamp` |
| `system_settings` | Persisted app, theme & gateway config | `key`, `category`, `value`, `last_modified_by` |

## Retention & Purge
`POST /api/v1/settings/purge-database` deletes records older than `N` days (`1`–`7` days via Settings UI) from time-series/history tables (`rfid_events`, `observation_windows`, `reconciliation_history`, `inventory_movements`, `location_predictions`, `ai_predictions`, `verification_logs`, `ground_truth_verifications`, resolved `discrepancies`, `system_events`, `audit_logs`) without deleting master `users`, `products`, `shelves`, `antennas`, `rfid_tags`, or `inventory` rows.
