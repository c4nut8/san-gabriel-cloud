#!/usr/bin/env bash
# Vuelve a publicar solo el código (sin tocar la infraestructura).
set -euo pipefail
cd "$(dirname "$0")/.."
RG="${1:-rg-sangabriel}"
WEB=$(az webapp list -g "$RG" --query "[0].name" -o tsv)
rm -f app.zip && (cd app && zip -qr ../app.zip . -x "node_modules/*" "data/*" "test/*")
az webapp deploy -g "$RG" -n "$WEB" --src-path app.zip --type zip --timeout 600 -o none
echo "Publicado en https://$(az webapp show -g "$RG" -n "$WEB" --query defaultHostName -o tsv)"
