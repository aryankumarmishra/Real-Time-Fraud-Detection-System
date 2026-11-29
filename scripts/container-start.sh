#!/bin/sh
set -eu
if [ "$(id -u)" = 0 ]; then
  chown fraudlens:fraudlens /data
  exec setpriv --reuid=10001 --regid=10001 --init-groups uvicorn backend.main:app --host 0.0.0.0 --port "${PORT:-8000}" --workers 1 --ws-max-size 65536 --ws-max-queue 16
fi
exec uvicorn backend.main:app --host 0.0.0.0 --port "${PORT:-8000}" --workers 1 --ws-max-size 65536 --ws-max-queue 16
