#!/usr/bin/env bash
# Elimina TODOS los recursos del proyecto para que no sigan consumiendo crédito.
set -euo pipefail
RG="${1:-rg-sangabriel}"
read -r -p "Se eliminará el grupo de recursos '$RG' y todo su contenido. Escriba ELIMINAR para confirmar: " ok
[[ "$ok" == "ELIMINAR" ]] || { echo "Cancelado."; exit 1; }
az group delete -n "$RG" --yes --no-wait
echo "Eliminación en curso. Key Vault queda 7 días en 'eliminación temporal' (sin costo)."
