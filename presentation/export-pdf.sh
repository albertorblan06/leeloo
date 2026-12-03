#!/bin/bash
# Exports the deck to PDF through headless Chrome (print mode: every slide in its final state, 3D frozen as a still).
set -euo pipefail
cd "$(dirname "$0")"
PORT=8765
python3 -m http.server "$PORT" >/dev/null 2>&1 & SRV=$!
trap 'kill $SRV' EXIT
sleep 1
CH="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
"$CH" --headless=new --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist \
  --no-pdf-header-footer --virtual-time-budget=120000 --print-to-pdf=leeloo-presentacion.pdf \
  "http://localhost:$PORT/index.html?print"
echo "wrote $(pwd)/leeloo-presentacion.pdf"
