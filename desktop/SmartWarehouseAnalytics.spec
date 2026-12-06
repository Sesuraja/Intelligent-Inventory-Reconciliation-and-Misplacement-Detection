# -*- mode: python ; coding: utf-8 -*-
import os
from PyInstaller.utils.hooks import collect_submodules, collect_data_files

ROOT = os.path.abspath(os.path.join(SPECPATH, ".."))
BACKEND = os.path.join(ROOT, "backend")
FRONTEND_DIST = os.path.join(ROOT, "frontend", "dist")
ICON_PATH = os.path.join(SPECPATH, "app_icon.ico")
VERSION_INFO = os.path.join(SPECPATH, "version_info.txt")

hidden_imports = []
hidden_imports += collect_submodules("app")
hidden_imports += collect_submodules("uvicorn")
hidden_imports += collect_submodules("fastapi")
hidden_imports += collect_submodules("starlette")
hidden_imports += collect_submodules("pydantic")
hidden_imports += collect_submodules("pydantic_settings")
hidden_imports += collect_submodules("sqlalchemy")
hidden_imports += collect_submodules("sklearn")
hidden_imports += collect_submodules("scipy")
hidden_imports += collect_submodules("passlib")
hidden_imports += collect_submodules("jose")
hidden_imports += collect_submodules("webview")
hidden_imports += [
    "bcrypt",
    "multipart",
    "python_multipart",
    "websockets",
    "anyio",
    "httptools",
    "h11",
    "clr_loader",
    "pythonnet",
]

datas = [
    (FRONTEND_DIST, "dist"),
    (os.path.join(SPECPATH, "app_icon.ico"), "desktop"),
    (os.path.join(SPECPATH, "app_icon.png"), "desktop"),
]

# Include pre-seeded SQLite database if present so first-run works offline immediately
seed_db = os.path.join(ROOT, "backend", "inventory_rfid.db")
if not os.path.exists(seed_db):
    seed_db = os.path.join(ROOT, "inventory_rfid.db")
if os.path.exists(seed_db):
    datas.append((seed_db, "."))

datas += collect_data_files("webview")
datas += collect_data_files("sklearn")

a = Analysis(
    [os.path.join(SPECPATH, "launcher.py")],
    pathex=[BACKEND, ROOT],
    binaries=[],
    datas=datas,
    hiddenimports=hidden_imports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=["pytest", "tkinter.test"],
    noarchive=False,
    optimize=0,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="Intelligent Inventory Reconciliation and Misplacement Detection",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=ICON_PATH,
    version=VERSION_INFO,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="Intelligent Inventory Reconciliation and Misplacement Detection",
)
