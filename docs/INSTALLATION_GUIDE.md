# Installation & Desktop Packaging Guide

## 1. Prerequisites
- **Python**: 3.11+ (verified on Python 3.14.5)
- **Node.js**: 18+ & npm
- **Windows OS** (for PyWebView desktop `.exe` packaging)

## 2. Backend & Frontend Setup
```bash
# 1. Install backend dependencies
pip install -r backend/requirements.txt

# 2. Build frontend production bundle
cd frontend
npm install
npm run build
cd ..

# 3. Start unified FastAPI + React server
python run_server.py
```
Access the web application at `http://localhost:8000/`.

### Database Configuration (Local vs Cloud)
- **Local Development / Desktop**: Uses SQLite (`backend/inventory_rfid.db` or `%LOCALAPPDATA%\SmartWarehouseAnalytics\inventory_rfid.db`) by default when `DATABASE_URL` is not set.
- **Cloud / Render + Neon PostgreSQL**: Set `DATABASE_URL` in environment variables (e.g., `postgresql://...` with `sslmode=require`) and configure the single-tenant **API Host URL** in **Settings**. `keep_alive.py` is available to keep cloud instances warm.

## 3. Building the Windows Desktop Executable (`.exe`)
Run the automated build script from the repository root:
```bat
build_windows_exe.bat
```
This script:
1. Builds `frontend/dist` (`tsc -b && vite build`).
2. Generates multi-resolution `desktop/app_icon.ico` and `desktop/app_icon.png` from `Smart Warehouse Analytics Logo.png`.
3. Runs `PyInstaller --noconfirm --clean desktop\SmartWarehouseAnalytics.spec` (`upx=False` for fast startup).

Output executable:
`dist\Intelligent Inventory Reconciliation and Misplacement Detection\Intelligent Inventory Reconciliation and Misplacement Detection.exe`

### Desktop Runtime Database
- Writable SQLite database: `%LOCALAPPDATA%\SmartWarehouseAnalytics\inventory_rfid.db`
- First launch copies the bundled `backend/inventory_rfid.db` automatically (and refreshes it if empty or containing legacy demo accounts).
