#!/usr/bin/env python3
"""
Smart Warehouse Analytics — Windows Desktop Application Launcher
Packages the FastAPI + AIoT UHF RFID backend and React SaaS frontend
into a standalone native Windows desktop application using pywebview.
"""

import os
import sys
import time
import base64
import shutil
import socket
import sqlite3
import ctypes
import threading
import urllib.request
import webbrowser
from pathlib import Path

# Limit OpenBLAS/MKL/OMP threads on Windows to avoid memory contention
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")
os.environ.setdefault("OMP_NUM_THREADS", "1")

APP_NAME = "Intelligent Inventory Reconciliation and Misplacement Detection"
APP_TITLE = "Intelligent Inventory Reconciliation and Misplacement Detection"
APP_ID = "IntelligentInventoryReconciliation.MisplacementDetection.Desktop.1.2"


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
    # Ensure backend package is importable
    if getattr(sys, "frozen", False):
        backend_path = bundle_dir
    else:
        backend_path = bundle_dir / "backend"
    if str(backend_path) not in sys.path:
        sys.path.insert(0, str(backend_path))

    # Load .env if bundled or alongside executable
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

    # Prepare writable SQLite database path in %LOCALAPPDATA%\SmartWarehouseAnalytics
    target_db = data_dir / "inventory_rfid.db"
    needs_seed = not target_db.exists()
    if not needs_seed:
        try:
            conn = sqlite3.connect(str(target_db))
            user_count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
            has_legacy_demo = conn.execute(
                "SELECT COUNT(*) FROM users WHERE email = 'admin@warehouse.io'"
            ).fetchone()[0]
            conn.close()
            if user_count == 0 or has_legacy_demo > 0:
                needs_seed = True
        except Exception:
            needs_seed = True

    if needs_seed:
        # Copy pre-seeded database if included in the bundle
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

    # Only override DATABASE_URL if not explicitly set to an external DB (e.g. Postgres)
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


def _get_logo_data_uri(bundle_dir: Path) -> str:
    for candidate in [
        bundle_dir / "desktop" / "app_icon.png",
        bundle_dir / "app_icon.png",
        bundle_dir / "Smart Warehouse Analytics Logo.png",
    ]:
        if candidate.exists():
            try:
                b64 = base64.b64encode(candidate.read_bytes()).decode("ascii")
                return f"data:image/png;base64,{b64}"
            except Exception:
                pass
    return ""


def _build_loading_html(bundle_dir: Path) -> str:
    logo_uri = _get_logo_data_uri(bundle_dir)
    logo_html = (
        f'<img src="{logo_uri}" alt="App Logo" class="logo-img" />'
        if logo_uri
        else '<div class="logo-fallback">RF</div>'
    )
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Intelligent Inventory Reconciliation and Misplacement Detection</title>
<style>
  * {{ box-sizing: border-box; }}
  html, body {{
    height: 100%;
    margin: 0;
    font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: linear-gradient(135deg, #F8FAFC 0%, #EFF6FF 50%, #F1F5F9 100%);
    color: #0F172A;
    display: flex;
    align-items: center;
    justify-content: center;
  }}
  .card {{
    width: 100%;
    max-width: 460px;
    background: #FFFFFF;
    border: 1px solid #E2E8F0;
    border-radius: 20px;
    padding: 36px 32px 30px;
    box-shadow: 0 20px 45px -15px rgba(15, 23, 42, 0.12);
    text-align: center;
  }}
  .logo-wrap {{
    width: 72px;
    height: 72px;
    margin: 0 auto 18px;
    border-radius: 18px;
    background: #F8FAFC;
    border: 1px solid #E2E8F0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 8px;
    box-shadow: 0 6px 16px rgba(37, 99, 235, 0.10);
  }}
  .logo-img {{
    width: 100%;
    height: 100%;
    object-fit: contain;
    border-radius: 10px;
  }}
  .logo-fallback {{
    font-weight: 800;
    font-size: 20px;
    color: #2563EB;
  }}
  .badge {{
    display: inline-block;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #1D4ED8;
    background: #EFF6FF;
    border: 1px solid #BFDBFE;
    padding: 4px 10px;
    border-radius: 999px;
    margin-bottom: 12px;
  }}
  h1 {{
    font-size: 17px;
    font-weight: 700;
    color: #0F172A;
    margin: 0 0 8px;
    line-height: 1.35;
  }}
  .subtitle {{
    font-size: 12px;
    color: #64748B;
    margin: 0 0 22px;
  }}
  .progress-row {{
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11px;
    font-weight: 600;
    color: #475569;
    margin-bottom: 8px;
  }}
  .pct {{
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-weight: 700;
    color: #2563EB;
  }}
  .track {{
    width: 100%;
    height: 8px;
    background: #E2E8F0;
    border-radius: 999px;
    overflow: hidden;
  }}
  .fill {{
    height: 100%;
    width: 12%;
    background: linear-gradient(90deg, #2563EB 0%, #06B6D4 100%);
    border-radius: 999px;
    transition: width 0.25s ease;
  }}
</style>
</head>
<body>
  <div class="card">
    <div class="logo-wrap">{logo_html}</div>
    <span class="badge">UHF RFID • AIoT Platform</span>
    <h1>Intelligent Inventory Reconciliation and Misplacement Detection</h1>
    <p class="subtitle" id="statusText">Starting RFID &amp; AI reconciliation engine...</p>
    <div class="progress-row">
      <span>Loading application</span>
      <span class="pct" id="pctText">12%</span>
    </div>
    <div class="track">
      <div class="fill" id="progressFill"></div>
    </div>
  </div>
  <script>
    window.setProgress = function(pct, msg) {{
      var fill = document.getElementById('progressFill');
      var pctEl = document.getElementById('pctText');
      var statusEl = document.getElementById('statusText');
      if (fill) fill.style.width = pct + '%';
      if (pctEl) pctEl.textContent = pct + '%';
      if (statusEl && msg) statusEl.textContent = msg;
    }};
  </script>
</body>
</html>"""


def main() -> None:
    set_windows_app_id()
    bundle_dir = get_bundle_dir()
    data_dir = get_app_data_dir()
    setup_streams_and_logging(data_dir)
    configure_environment(bundle_dir, data_dir)

    port = find_available_port(8000)
    url = f"http://127.0.0.1:{port}/"

    server_holder: dict = {"server": None, "thread": None, "error": None}

    def start_backend() -> None:
        try:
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
            srv = uvicorn.Server(config)
            server_holder["server"] = srv
            srv.run()
        except Exception as exc:
            server_holder["error"] = exc
            print(f"Backend startup error: {exc}")

    server_thread = threading.Thread(target=start_backend, daemon=True)
    server_holder["thread"] = server_thread
    server_thread.start()

    # Locate icon for pywebview window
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

            window = webview.create_window(
                APP_TITLE,
                html=_build_loading_html(bundle_dir),
                width=1440,
                height=900,
                min_size=(1024, 700),
                resizable=True,
                text_select=True,
            )

            def navigate_when_ready() -> None:
                import json as _json
                stages = [
                    (25, "Initializing local SQLite database..."),
                    (48, "Loading FastAPI & UHF RFID services..."),
                    (72, "Starting AI reconciliation engine..."),
                    (88, "Waiting for health check..."),
                ]
                health_url = f"http://127.0.0.1:{port}/api/v1/system/health"
                deadline = time.monotonic() + 30.0
                stage_idx = 0
                ready = False
                while time.monotonic() < deadline:
                    try:
                        with urllib.request.urlopen(health_url, timeout=0.8) as resp:
                            if resp.status == 200:
                                ready = True
                                break
                    except Exception:
                        pass
                    if stage_idx < len(stages):
                        pct, msg = stages[stage_idx]
                        stage_idx += 1
                    else:
                        pct = min(96, 88 + int((time.monotonic() - (deadline - 30.0)) // 2))
                        msg = "Finalizing gateway connection..."
                    try:
                        window.evaluate_js(f"window.setProgress({pct}, {_json.dumps(msg)})")
                    except Exception:
                        pass
                    time.sleep(0.25)

                if ready:
                    try:
                        window.evaluate_js('window.setProgress(100, "Ready! Launching workspace...")')
                        time.sleep(0.15)
                        window.load_url(url)
                    except Exception:
                        pass

                    # Non-blocking background GitHub Release update check
                    def _bg_update_check() -> None:
                        try:
                            from app.core.updater import check_github_release, download_and_launch_installer
                            info = check_github_release(timeout=4.0)
                            if info.get("update_available") and info.get("download_url"):
                                ver = info.get("latest_version")
                                res = ctypes.windll.user32.MessageBoxW(
                                    0,
                                    f"A new application update (v{ver}) is available.\n\nDownload and install now?",
                                    APP_TITLE,
                                    0x00000004 | 0x00000040,  # MB_YESNO | MB_ICONINFORMATION
                                )
                                if res == 6:  # IDYES
                                    download_and_launch_installer(info["download_url"], info.get("asset_name"))
                                    try:
                                        window.destroy()
                                    except Exception:
                                        pass
                        except Exception:
                            pass

                    threading.Thread(target=_bg_update_check, daemon=True).start()

            webview.start(navigate_when_ready, icon=icon_path, private_mode=False)
        except Exception as exc:
            print(f"Native WebView unavailable ({exc}), falling back to default browser.")
            use_browser = True

    if use_browser:
        wait_for_server(port, timeout=30.0)
        webbrowser.open(url)
        try:
            while server_thread.is_alive():
                time.sleep(0.5)
        except KeyboardInterrupt:
            pass

    # Graceful shutdown (triggers FastAPI lifespan shutdown & SQLite WAL checkpoint)
    srv = server_holder.get("server")
    if srv is not None:
        srv.should_exit = True
    server_thread.join(timeout=5.0)


if __name__ == "__main__":
    main()
