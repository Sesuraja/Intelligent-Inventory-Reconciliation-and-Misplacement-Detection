#!/usr/bin/env python3
"""
Smart Warehouse Analytics — Windows Desktop Application Launcher
Packages the FastAPI + AIoT UHF RFID backend and React SaaS frontend
into a standalone native Windows desktop application using pywebview.
"""

import os
import sys
import time
import shutil
import socket
import ctypes
import threading
import urllib.request
import webbrowser
from pathlib import Path

# Limit OpenBLAS/MKL/OMP threads on Windows to avoid memory contention
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")
os.environ.setdefault("OMP_NUM_THREADS", "1")

APP_NAME = "Smart Warehouse Analytics"
APP_TITLE = "Smart Warehouse Analytics — Intelligent Inventory Reconciliation"
APP_ID = "SmartWarehouseAnalytics.InventoryReconciliation.Desktop.1.2"


def get_bundle_dir() -> Path:
    """Return the PyInstaller _MEIPASS directory when frozen, else repo root."""
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS)
    return Path(__file__).resolve().parent.parent


def get_app_data_dir() -> Path:
    """Return a writable per-user application data directory on Windows."""
    local_app_data = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
    data_dir = Path(local_app_data) / "SmartWarehouseAnalytics"
    data_dir.mkdir(parents=True, exist_ok=True)
    return data_dir


def setup_streams_and_logging(data_dir: Path) -> Path:
    """Ensure sys.stdout and sys.stderr are valid writable streams in GUI mode."""
    log_dir = data_dir / "logs"
    log_dir.mkdir(parents=True, exist_ok=True)
    log_file = log_dir / "app.log"

    if sys.stdout is None or sys.stderr is None:
        log_handle = open(log_file, "a", encoding="utf-8", buffering=1)
        if sys.stdout is None:
            sys.stdout = log_handle
        if sys.stderr is None:
            sys.stderr = log_handle
    return log_file


def configure_environment(bundle_dir: Path, data_dir: Path) -> None:
    """Configure sys.path, database location, and environment variables before importing backend."""
    if getattr(sys, "frozen", False):
        backend_path = bundle_dir
    else:
        backend_path = bundle_dir / "backend"
    if str(backend_path) not in sys.path:
        sys.path.insert(0, str(backend_path))

    env_candidates = [
        Path(sys.executable).parent / ".env" if getattr(sys, "frozen", False) else bundle_dir / ".env",
        bundle_dir / ".env",
    ]
    for env_path in env_candidates:
        if env_path.exists():
            try:
                for line in env_path.read_text(encoding="utf-8").splitlines():
                    line = line.strip()
                    if not line or line.startswith("#") or "=" not in line:
                        continue
                    k, v = line.split("=", 1)
                    k = k.strip()
                    v = v.strip().strip('"').strip("'")
                    os.environ.setdefault(k, v)
            except Exception:
                pass

    target_db = data_dir / "inventory_rfid.db"
    if not target_db.exists():
        for seed_candidate in [
            bundle_dir / "inventory_rfid.db",
            bundle_dir / "backend" / "inventory_rfid.db",
        ]:
            if seed_candidate.exists():
                try:
                    shutil.copy2(seed_candidate, target_db)
                    break
                except Exception:
                    pass

    existing_db_url = os.environ.get("DATABASE_URL", "")
    if not existing_db_url or existing_db_url.startswith("sqlite"):
        sqlite_uri = f"sqlite:///{target_db.as_posix()}"
        os.environ["DATABASE_URL"] = sqlite_uri


def find_available_port(preferred: int = 8000) -> int:
    """Return preferred port if free on localhost, otherwise an ephemeral free port."""
    for port in (preferred, 0):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return s.getsockname()[1]
            except OSError:
                continue
    return 8000


def wait_for_server(port: int, timeout: float = 20.0) -> bool:
    """Poll the FastAPI health endpoint until it responds or timeout expires."""
    url = f"http://127.0.0.1:{port}/api/v1/system/health"
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1.0) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.2)
    return False


def set_windows_app_id() -> None:
    """Set explicit Windows AppUserModelID so taskbar displays our custom icon."""
    try:
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(APP_ID)
    except Exception:
        pass


def main() -> None:
    set_windows_app_id()
    bundle_dir = get_bundle_dir()
    data_dir = get_app_data_dir()
    setup_streams_and_logging(data_dir)
    configure_environment(bundle_dir, data_dir)

    port = find_available_port(8000)
    url = f"http://127.0.0.1:{port}/"

    import uvicorn
    from app.main import app as fastapi_app

    config = uvicorn.Config(
        fastapi_app,
        host="127.0.0.1",
        port=port,
        log_level="info",
        access_log=False,
        use_colors=False,
    )
    server = uvicorn.Server(config)

    server_thread = threading.Thread(target=server.run, daemon=True)
    server_thread.start()

    wait_for_server(port, timeout=20.0)

    icon_path = None
    for candidate in [
        bundle_dir / "desktop" / "app_icon.ico",
        bundle_dir / "app_icon.ico",
        bundle_dir / "desktop" / "app_icon.png",
    ]:
        if candidate.exists():
            icon_path = str(candidate)
            break

    use_browser = "--browser" in sys.argv
    if not use_browser:
        try:
            import webview

            webview.create_window(
                APP_TITLE,
                url=url,
                width=1440,
                height=900,
                min_size=(1024, 700),
                resizable=True,
                text_select=True,
            )
            webview.start(icon=icon_path, private_mode=False)
        except Exception as exc:
            print(f"Native WebView unavailable ({exc}), falling back to default browser.")
            use_browser = True

    if use_browser:
        webbrowser.open(url)
        try:
            while server_thread.is_alive():
                time.sleep(0.5)
        except KeyboardInterrupt:
            pass

    server.should_exit = True
    server_thread.join(timeout=5.0)


if __name__ == "__main__":
    main()
