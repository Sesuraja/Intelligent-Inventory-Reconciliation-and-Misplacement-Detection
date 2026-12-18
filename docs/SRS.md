# Software Requirements Specification (SRS)

## 1. Purpose
Provide real-time UHF RFID inventory reconciliation, shelf-level misplacement detection, ambiguity handling, missing/unread disambiguation, physical ground-truth verification, and enterprise audit reporting across web and Windows desktop deployments.

## 2. Functional Requirements
- **FR-1 Live Hardware Telemetry**: Poll live Aperture UHF RFID Gateway endpoints (`latest` & `history`), normalize EPCs, antenna ports, RSSI (`dBm`), and batch read counts.
- **FR-2 Weighted Antenna Location Inference**: Compute $\text{Score} = 0.50 R + 0.30 C + 0.20 S$ and $\text{ConfidenceGap} = \text{Score}_1 - \text{Score}_2$ per EPC to classify `IN_PLACE`, `MISPLACED`, `AMBIGUOUS`, `POSSIBLE_UNREAD`, and `LIKELY_MISSING`.
- **FR-3 Missing vs Unread Disambiguation**: Enforce `> 120s` staleness checks and `ReadReliabilityModel` so reader/antenna outages or RF shielding never trigger false `LIKELY_MISSING` shrinkage alerts.
- **FR-4 Human-in-the-Loop Verification**: Support physical handheld / supervisor verification (`GroundTruthVerification` + `VerificationLog`) with searchable/filterable 3-way reconciliation comparison ledgers.
- **FR-5 Live 3D Warehouse, Filters & Alerts**: Render 3D rack bays with color-coded blinking carton twins (`Emerald` In-Place, `Amber` Misplaced, `Violet` Ambiguous, `Rose` Missing/Unread), provide search/dropdown/Reset filters across **Inventory**, **Live Monitoring**, **AI Exceptions**, **History**, and **Reports**, and manage `Alerts & Faults` inside **AI Exceptions**.
- **FR-6 RBAC, Theme & Voice Alerts**: JWT Bearer auth (login via email or username), admin-only user creation, database-persisted **Role-Based Navigation & Feature Access Matrix** enforced on the collapsible sidebar, plus customizable **Theme, Font & Graph Colors** and **Alert Sound & Voice** (Alarm or male/female Voice alerts with configurable repeat intervals) in **Settings**.
- **FR-7 Exports & Retention**: Export filtered reconciliation & audit ledgers to theme-styled **PDF, Excel (.xlsx), CSV, and JSON**, and purge historical records older than 1–7 days in real time via **Settings → Database Delete & Retention**.
