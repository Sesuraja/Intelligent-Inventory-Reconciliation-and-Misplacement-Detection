# Test Plan & Verification Suite

## 1. Backend & API Verification
Verify the FastAPI server startup, RFID collector loop, and database connectivity against either local SQLite or PostgreSQL (`DATABASE_URL`):
```powershell
# Start unified backend + frontend server
python run_server.py

# Check API health endpoint
Invoke-RestMethod http://localhost:8000/api/v1/system/health
```
Interactive OpenAPI documentation is also accessible from **Settings → Signed-in Operator → API Docs** (`/docs`).

## 2. Frontend & Desktop Build Verification
```powershell
cd frontend; npm run build    # TypeScript check (tsc -b) + Vite production bundle
cmd /c build_windows_exe.bat  # Full React + PyInstaller .exe package verification
```

## 3. Functional Verification Checklist
- **Authentication & RBAC**: Login by email/username, sidebar collapse/expand toggle, role matrix updates in **User & Roles**.
- **Inventory & Hardware**: Filter and Reset across **Products & SKUs**, **EPC / Tags**, **Shelves**, **Readers**, and **Antennas** (`Live EPCs` / `Avg RSSI`).
- **Live Monitoring & AI Exceptions**: 3D Warehouse rack/status/search filters, Raw Event Stream filters (EPC, Reader, Antenna Port, Source, Min RSSI), Discrepancy shelf/type/search filters, 3-Way Ledger filters, and Alerts severity/status/search filters.
- **Settings, Voice & Exports**: Theme/Font/Graph Color changes reflected across UI and PDF exports; Alarm/Voice alert playback and customizable repeat interval; 1–7 day database retention purge.
