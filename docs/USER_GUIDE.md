# Operator & Administrator User Guide

## 1. Signing In
Launch the web app (`http://localhost:8000/`) or `Intelligent Inventory Reconciliation and Misplacement Detection.exe`.
- Sign in using either your **email** or **username** and password.
- On `.exe` startup, the branded loading screen displays the app logo and live `12%–100%` boot progress.

## 2. Daily Operations
- **Dashboard**: Monitor `Registered Tags`, `In-Place` (`Verified on Expected Shelf`), `Misplaced`, `Missing`, `Ambiguous` (violet), shelf expected-vs-observed distribution, and the **Physical Ground Truth Verification Feed**.
- **WMS Operations**: Manage authoritative master stock, expected shelf locations, and authorized transfers.
- **Inventory**: Manage SKUs, RFID tags, readers, and antenna-to-shelf port assignments (`ANT-01` → `SHELF_A`, `ANT-02` → `SHELF_B`).
- **Live Monitoring**:
  - **3D Warehouse**: Inspect live 3D rack bays (`Emerald` = In Place, `Amber` = Misplaced, `Violet` = Ambiguous, `Rose` dashed = Missing/Unread) and filter by status.
  - **Event Stream (Raw)**: View live normalized RFID tag reads.
- **AI Exceptions**:
  - **Discrepancies**, **Verification & Actions**, **Session & Ground Truth**, and **Alerts & Faults** (acknowledge, snooze, or resolve hardware/system alerts).
- **Reports**: Filter 7-day reconciliation history, customize columns, and export to **PDF, Excel (.xlsx), CSV, or JSON**.

## 3. Administration (Settings & User/Roles)
- **Settings → Database Delete & Retention**: Select `1 Day` to `7 Days` from **Delete Data Older Than** and click **Submit** to purge historical telemetry, logs, and resolved exceptions in real time.
- **User & Roles**:
  - New user accounts are restricted to the **Administrator** role.
  - Toggle any module in the **Role-Based Navigation & Feature Access Matrix** to immediately update sidebar permissions for each role.
