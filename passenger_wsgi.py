"""
Phusion Passenger WSGI entrypoint for cPanel "Setup Python App".

cPanel Configuration:
  - Application root:    /home/<cpanel_user>/<app_folder>
  - Application URL:     your domain or subdomain
  - Application startup: passenger_wsgi.py
  - Entry point:         application
"""

import os
import sys

# Limit OpenBLAS/MKL/OMP threads for shared hosting memory/process limits
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")
os.environ.setdefault("OMP_NUM_THREADS", "1")

PROJECT_ROOT = os.path.dirname(os.path.abspath(__file__))
BACKEND_DIR = os.path.join(PROJECT_ROOT, "backend")

if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

os.chdir(BACKEND_DIR)

from a2wsgi import ASGIMiddleware
from app.main import app as asgi_app

application = ASGIMiddleware(asgi_app)
