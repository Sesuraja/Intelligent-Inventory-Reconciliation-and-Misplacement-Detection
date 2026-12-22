#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$APP_DIR"

HOST_IP="${HOST_IP:-208.109.35.162}"
PORT="${PORT:-8000}"

# Create production .env if missing
if [ ! -f .env ]; then
  SECRET=$(python3 -c "import secrets; print(secrets.token_urlsafe(48))")
  cat > .env <<EOF
APP_ENV=production
APP_NAME=Inventory Intelligence
DATABASE_URL=sqlite:///./inventory_rfid.db
JWT_SECRET=${SECRET}
ACCESS_TOKEN_EXPIRE_MINUTES=1440
REQUIRE_AUTH=true
OPERATING_MODE=PHYSICAL
API_PREFIX=/api/v1
FRONTEND_ORIGIN=http://${HOST_IP}:${PORT}
CORS_ORIGINS=["http://${HOST_IP}:${PORT}","http://localhost:${PORT}"]
LOG_LEVEL=INFO
EOF
  echo "Created .env for http://${HOST_IP}:${PORT}"
fi

# Create Python virtual environment and install dependencies
if [ ! -d .venv ]; then
  python3 -m venv .venv
fi
source .venv/bin/activate
pip install --upgrade pip
pip install -r backend/requirements.txt

# Start server in background with nohup
nohup .venv/bin/python run_server.py --host 0.0.0.0 --port "${PORT}" --no-reload > server.log 2>&1 &
echo "Server started on http://${HOST_IP}:${PORT}/ (PID $!)"
echo "Logs: $APP_DIR/server.log"
