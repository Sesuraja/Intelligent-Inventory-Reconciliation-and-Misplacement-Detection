# Intelligent Inventory Reconciliation and Misplacement Detection

An enterprise-grade warehouse intelligence and UHF RFID reconciliation platform built with **Python, FastAPI, Scikit-learn, SQLAlchemy, React, TypeScript, Tailwind CSS, and PyWebView**.

Designed for automated logistics centers and smart shelves to classify every tagged item into accurate operational states:
1. **`IN_PLACE`** — Expected shelf has a clearly dominant weighted antenna score.
2. **`MISPLACED`** — Another shelf consistently has a clearly higher weighted score with sufficient `ConfidenceGap` and sustained reads.
3. **`AMBIGUOUS`** — Two or more shelves have similar scores (`ConfidenceGap` below threshold or cross-reading overlap); triggers verification instead of guessing.
4. **`POSSIBLE_UNREAD`** — Reader/antenna outage or RF shadowing (metal/liquid packaging) prevents reliable detection.
5. **`LIKELY_MISSING`** — Reader and expected antenna are online, but the tag has not been observed past the staleness threshold (`> 120s`).
6. **Human Verification States** — `PENDING_VERIFICATION`, `VERIFIED`, `RESOLVED` via physical handheld or supervisor audit.

---

## 1. System Architecture

```
+-----------------------------------------------------------------------------------------+
|                             PHYSICAL UHF RFID GATEWAY LAYER                             |
|   Live Aperture UHF RFID Gateway (Reader 100EHH5323020053 • HTTPS Telemetry Polling)    |
|   Antenna Ports: Port 1 (ANT-01 -> SHELF_A), Port 2 (ANT-02 -> SHELF_B), ...            |
+-----------------------------------------------------------------------------------------+
                                             |
                                 Live Telemetry (epc, ant, rssi, count)
                                             v
+-----------------------------------------------------------------------------------------+
|                              ENGINE 1: RFID HARDWARE ENGINE                             |
|   • gateway_adapter.py (Aperture HTTP Gateway adapter: /telemetry/latest & /history)    |
|   • event_validator.py & event_normalizer.py (EPC normalization, UTC timestamps)        |
|   • event_collector.py (2s polling, 30s sliding window, 6s reconciliation, WebSocket)   |
+-----------------------------------------------------------------------------------------+
                                             |
                                   Normalized RFID Events
                                             v
+-----------------------------------------------------------------------------------------+
|                        ENGINE 2: INVENTORY & RECONCILIATION ENGINE                      |
|   • Weighted Antenna Scoring & ConfidenceGap evaluation per EPC                         |
|   • Authoritative WMS Master comparison & authorized movement tracking                  |
|   • Staleness & Read-Reliability check (> 120s unseen -> POSSIBLE_UNREAD / MISSING)     |
|   • Real-time SQLite WAL / PostgreSQL persistence + WebSocket broadcast + cache invalidation |
+-----------------------------------------------------------------------------------------+
                                             ^
                                             | Calibrated Scores & Explanations
                                             v
+-----------------------------------------------------------------------------------------+
|                                ENGINE 3: AI INTELLIGENCE ENGINE                         |
|   • location_inference.py: Weighted Antenna Scoring (0.50R + 0.30C + 0.20S) + Softmax   |
|   • read_reliability.py: Lazy-trained Calibrated GradientBoostingClassifier             |
|   • root_cause.py: 5-class root-cause hypothesis & evidence explainer                   |
|   • demand_forecasting.py & cycle_counting.py (P1 stockout & audit prioritization)       |
+-----------------------------------------------------------------------------------------+
                                             |
                                   REST APIs & WebSockets
                                             v
+-----------------------------------------------------------------------------------------+
|                  WEB & WINDOWS DESKTOP APPLICATION (REACT + PYWEBVIEW)                  |
|   • Dashboard (Hourly Discrepancy Timeline) • WMS Operations • Inventory (+ Filters)    |
|   • Live Monitoring (3D Twin & Raw Stream + Filters) • AI Exceptions (+ Filters)        |
|   • History • Reports (Theme-Styled PDF/Excel/CSV/JSON) • Settings (Theme/Font/Voice)   |
|   • Users & Roles (Database-Persisted RBAC Matrix)                                      |
+-----------------------------------------------------------------------------------------+
```

---

## 2. Location Inference Algorithm & Formulas

### Weighted Antenna Scoring Formula
For each active antenna port covering a candidate shelf, `LocationInferenceEngine` (`backend/app/ai/location_inference.py`) computes:

$$\text{Score} = 0.50 R + 0.30 C + 0.20 S$$

Where:
- **$R$ (`norm_rssi`)**: Normalized median RSSI between `noise_floor` ($\le -98.0\text{ dBm}$) and `baseline_rssi` (default $-45.0\text{ dBm}$), clamped to $[0, 1]$.
- **$C$ (`count_factor`)**: Normalized read count = $\frac{\text{read\_count}}{\max(\text{read\_count across antennas})}$.
- **$S$ (`preponderance_factor`)**: Read share = $\frac{\text{read\_count}}{\text{total\_system\_reads}}$.
- **Side-lobe leakage damping**: If `median_rssi < leakage_threshold` ($-68.0\text{ dBm}$) and `count_factor < 0.35`, `Score` is multiplied by `0.65`.

### Probability Calibration & Confidence Gap
- **Softmax Probabilities**: $P_i = \text{softmax}(\text{Score}_i / T)$ with temperature $T = 0.32$.
- **Confidence Gap**:
  $$\text{ConfidenceGap} = \text{Score}_1 - \text{Score}_2$$
- **Decision Rules**:
  - **`AMBIGUOUS`**: Triggered when $\ge 2$ shelves detect the EPC with close scores (`confidence_gap < 0.18` and $\min(\text{count}_1, \text{count}_2) \ge 2$, or $|\text{RSSI}_1 - \text{RSSI}_2| < 6.0\text{ dB}$ with $\min(\text{count}_1, \text{count}_2) \ge 5$ and `prob_gap < 0.28` or `top_prob < 0.65`).
  - **`IN_PLACE`**: Top shelf equals expected shelf with sufficient evidence.
  - **`MISPLACED`**: Top shelf differs from expected shelf, no cross-reading, `confidence_gap >= 0.20`, `probability >= 0.72`, `read_count >= 3`, and `median_rssi >= -78.0 dBm`.
  - **`POSSIBLE_UNREAD` / `LIKELY_MISSING`**: Zero detections in the current window and unseen $> 120\text{s}$ (or reader/antenna offline), evaluated via `ReadReliabilityModel`.

---

## 3. Navigation Modules & Key Features

1. **Dashboard**: Live KPIs (`Registered Tags`, `In-Place`, `Misplaced`, `Missing`, `Ambiguous`), **Inventory Status Breakdown** donut, shelf expected-vs-observed bar chart, and hourly **Discrepancy Timeline** (bar/pencil chart calculated from reconciliation history with a **Full History** modal).
2. **WMS Operations**: Master WMS stock ledger, expected shelf assignments, and authorized transactions.
3. **Inventory**: Product SKUs, RFID tags, shelves, readers, and antenna-to-shelf port mapping (`Live EPCs` / `Avg RSSI` columns) with search, category, shelf, zone, status, tag-state, and **Reset** filters across every subpage.
4. **Live Monitoring**:
   - **3D Warehouse**: Interactive 3D rack & carton twin with live blinking RFID LEDs (`Emerald` = In Place, `Amber` = Misplaced, `Violet` = Ambiguous, `Rose` dashed = Missing/Unread) plus Search, Shelf, Box Status, and Reset filters.
   - **Event Stream (Raw)**: Real-time WebSocket RFID telemetry stream with EPC, Reader, Antenna Port, Source (`Physical`/`Simulation`), Min RSSI, and Reset filters.
5. **AI Exceptions**:
   - **Discrepancies** (Type pills, Search, Expected Shelf, Reset), **Verification & Actions**, **Session & Ground Truth** (Search, Outcome, Shelf, Reset on the 3-way comparison matrix), and **Alerts & Faults** (Search, Severity, Status, Reset).
6. **History**: 7-day real-time audit, movement, and reconciliation ledger with date/status/search filters.
7. **Reports**: Reconciliation summary (`Expected Live Tags`, `Observed by Readers`), per-shelf distribution, filters, and theme-styled **PDF, Excel (.xlsx), CSV, and JSON** exports.
8. **Settings**: Single-tenant **API Host URL** persistence, gateway polling interval, **Theme, Font & Graph Colors** (global accent theme, Unified Font Theme, chart palettes), **Alert Sound & Voice** (Alarm or male/female Voice alerts with customizable repeat seconds), **API Docs** / **Health Check** shortcuts, and **Database Delete & Retention** (1–7 days real-time purge).
9. **User & Roles**: Admin-only user account creation and database-persisted **Role-Based Navigation & Feature Access Matrix** enforced live on the collapsible sidebar, paired with custom themed **Confirmation** and draggable auto-hiding (10s) **Notification** popups.

---

## 4. Running & Building

### Web Application (Backend + Frontend)
```bash
# Backend + built frontend on http://localhost:8000
python run_server.py

# Or frontend development server:
cd frontend && npm install && npm run dev
```

### Windows Desktop Executable (`.exe`)
```bat
build_windows_exe.bat
```
Outputs: `dist\Intelligent Inventory Reconciliation and Misplacement Detection\Intelligent Inventory Reconciliation and Misplacement Detection.exe`
- Launches immediately with a branded loading screen (logo + live `0%–100%` progress).
- Supports login by either **email** or **username** (`POST /api/v1/auth/login`).
- Persists writable SQLite data in `%LOCALAPPDATA%\SmartWarehouseAnalytics\inventory_rfid.db`.

### Verification & Health Check
```powershell
# Frontend TypeScript & Vite production build
cd frontend; npm run build

# Verify backend API health
Invoke-RestMethod http://localhost:8000/api/v1/system/health
```
