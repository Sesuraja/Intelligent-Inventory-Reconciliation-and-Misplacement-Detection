"""
GitHub Releases Auto-Updater for Intelligent Inventory Reconciliation and Misplacement Detection.
"""

import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

from app.core.config import settings

DEFAULT_GITHUB_REPO = os.getenv(
    "GITHUB_UPDATE_REPO",
    "Sesuraja/Intelligent-Inventory-Reconciliation-and-Misplacement-Detection",
)


def _parse_version(ver: str) -> Tuple[int, ...]:
    nums = [int(x) for x in re.findall(r"\d+", ver or "0")]
    return tuple(nums) if nums else (0,)


def check_github_release(repo: Optional[str] = None, timeout: float = 5.0) -> Dict[str, Any]:
    """Checks GitHub Releases /releases/latest for a newer version."""
    target_repo = (repo or DEFAULT_GITHUB_REPO).strip()
    current_version = settings.VERSION
    api_url = f"https://api.github.com/repos/{target_repo}/releases/latest"

    req = urllib.request.Request(
        api_url,
        headers={
            "Accept": "application/vnd.github+json",
            "User-Agent": f"IntelligentInventoryReconciliation/{current_version}",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        return {
            "success": False,
            "repo": target_repo,
            "current_version": current_version,
            "update_available": False,
            "error": str(exc),
        }

    tag_name = str(data.get("tag_name") or "").strip()
    latest_version = tag_name.lstrip("vV") or current_version
    assets = data.get("assets") or []

    setup_asset = None
    for asset in assets:
        name = str(asset.get("name") or "")
        if name.lower().endswith(".exe") and "setup" in name.lower():
            setup_asset = asset
            break
    if not setup_asset:
        for asset in assets:
            if str(asset.get("name") or "").lower().endswith(".exe"):
                setup_asset = asset
                break

    update_available = _parse_version(latest_version) > _parse_version(current_version)
    return {
        "success": True,
        "repo": target_repo,
        "current_version": current_version,
        "latest_version": latest_version,
        "tag_name": tag_name,
        "update_available": update_available,
        "download_url": setup_asset.get("browser_download_url") if setup_asset else None,
        "asset_name": setup_asset.get("name") if setup_asset else None,
        "release_notes": (data.get("body") or "").strip()[:1000],
        "published_at": data.get("published_at"),
        "html_url": data.get("html_url"),
    }


def download_and_launch_installer(download_url: str, asset_name: Optional[str] = None) -> Path:
    """Downloads the Setup.exe from GitHub Releases and launches it silently (/SILENT)."""
    filename = asset_name or "Intelligent_Inventory_Setup.exe"
    dest_path = Path(tempfile.gettempdir()) / filename
    req = urllib.request.Request(
        download_url,
        headers={"User-Agent": f"IntelligentInventoryReconciliation/{settings.VERSION}"},
    )
    with urllib.request.urlopen(req, timeout=120.0) as resp, open(dest_path, "wb") as out:
        while True:
            chunk = resp.read(65536)
            if not chunk:
                break
            out.write(chunk)

    creation_flags = getattr(subprocess, "DETACHED_PROCESS", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
    cmd = [str(dest_path), "/SILENT"] if sys.platform == "win32" else [str(dest_path)]
    subprocess.Popen(cmd, creationflags=creation_flags if sys.platform == "win32" else 0)
    return dest_path
