#!/bin/sh
set -e
DATA="${PIXEL_DATA_DIR:-/data}"
mkdir -p "$DATA/plans" "$DATA/ha-export"
# First start: seed the volume with the example plans shipped in the repository.
if [ -z "$(ls -A "$DATA/plans" 2>/dev/null)" ]; then
  cp -r /app/seed/plans/. "$DATA/plans/" 2>/dev/null || true
fi
exec "$@"
