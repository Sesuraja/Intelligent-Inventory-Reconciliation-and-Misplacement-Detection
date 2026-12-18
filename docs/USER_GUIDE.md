# Operator & Administrator User Guide

## 1. Signing In
Launch the web app (`http://localhost:8000/`) or `Intelligent Inventory Reconciliation and Misplacement Detection.exe`.
- Sign in using either your **email** or **username** and password.
- On `.exe` startup, the branded loading screen displays the app logo and live `12%–100%` boot progress.

## 2. Daily Operations
- **Dashboard**: Monitor `Registered Tags`, `In-Place`, `Misplaced`, `Missing`, `Ambiguous`, **Inventory Status Breakdown**, shelf expected-vs-observed distribution, and the hourly **Discrepancy Timeline** (with bar chart and **Full History** modal).
- **WMS Operations**: Manage authoritative master stock, expected shelf locations, and authorized transfers.
- **Inventory**: Manage SKUs, RFID tags, shelves, readers, and antenna-to-shelf port assignments (`Live EPCs` / `Avg RSSI` columns) with search, category, shelf, zone, status, tag-state, and **Reset** filters on every subpage.
- **Live Monitoring**:
  - **3D Warehouse**: Inspect live 3D rack bays (`Emerald` = In Place, `Amber` = Misplaced, `Violet` = Ambiguous, `Rose` dashed = Missing/Unread) and filter by search, shelf, or box status.
  - **Event Stream (Raw)**: View live normalized RFID tag reads filtered by EPC, reader, antenna port, source (`Physical`/`Simulation`), and Min RSSI.
- **AI Exceptions**:
  - **Discrepancies** (filter by type, search, expected shelf), **Verification & Actions**, **Session & Ground Truth** (filter the 3-way comparison matrix by search, outcome, or shelf), and **Alerts & Faults** (filter by search, severity, or status; acknowledge, snooze, or resolve alerts).
- **History**: Filter 7-day audit, movement, and reconciliation records by date, status, or search.
- **Reports**: Filter reconciliation history, customize columns, and export to theme-styled **PDF, Excel (.xlsx), CSV, or JSON**.

## 3. Administration (Settings & User/Roles)
- **Settings → API Host & RFID Connection**: Configure the single-tenant **API Host URL** and polling interval (persisted to the database for automatic reader/tag sync across deployments).
- **Settings → Theme, Font & Graph Colors**: Customize the global accent theme, **Unified Font Theme (All Pages)**, and chart color combinations (also reflected in PDF exports and the login screen).
- **Settings → Alert Sound & Voice**: Choose **Alarm** or **Voice** notifications (male/female voice options) and customize repeat notification intervals in seconds for Misplaced/Missing alerts.
- **Settings → Database Delete & Retention**: Select `1 Day` to `7 Days` from **Delete Data Older Than** and click **Submit** to purge historical telemetry, logs, and resolved exceptions in real time. **API Docs** and **Health Check** shortcuts are available under the **Signed-in Operator** card.
- **User & Roles**:
  - New user accounts are restricted to the **Administrator** role.
  - Toggle any module in the **Role-Based Navigation & Feature Access Matrix** to immediately update sidebar permissions for each role, and use the top-left sidebar toggle to collapse or expand navigation.
