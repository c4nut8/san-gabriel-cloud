#!/usr/bin/env bash
# =====================================================================
# Pruebas de respaldo, recuperación y escalabilidad (para evidencias)
# Uso: bash scripts/recuperacion.sh <accion> [grupo-de-recursos]
#   acciones: info | restaurar-bd | escalar | desescalar | reiniciar
# =====================================================================
set -euo pipefail
ACCION="${1:-info}"
RG="${2:-rg-sangabriel-cl}"
SQL=$(az sql server list -g "$RG" --query "[0].name" -o tsv)
WEB=$(az webapp list -g "$RG" --query "[0].name" -o tsv)
PLAN=$(az appservice plan list -g "$RG" --query "[0].name" -o tsv)
DB=sangabrieldb

case "$ACCION" in
  info)
    echo "--- Punto de restauración más antiguo disponible (PITR) ---"
    az sql db show -g "$RG" -s "$SQL" -n "$DB" --query "{bd:name, estado:status, sku:currentSku.name, restauracion_desde:earliestRestoreDate}" -o table
    echo "--- Retención de copias ---"
    az sql db str-policy show -g "$RG" -s "$SQL" -n "$DB" -o table
    echo "--- Instancias de la aplicación ---"
    az appservice plan show -g "$RG" -n "$PLAN" --query "{plan:name, sku:sku.name, instancias:sku.capacity}" -o table
    ;;
  restaurar-bd)
    # Restaura la base a como estaba hace 10 minutos en una base NUEVA (no pisa la original)
    PUNTO=$(date -u -d '-10 min' +%Y-%m-%dT%H:%M:%SZ)
    echo "Restaurando $DB al punto $PUNTO como ${DB}-restaurada ..."
    az sql db restore -g "$RG" -s "$SQL" -n "$DB" --dest-name "${DB}-restaurada" --time "$PUNTO" \
      --service-objective Basic --backup-storage-redundancy Local
    echo "Listo. Verifique en el portal y ELIMINE la copia después (genera costo):"
    echo "  az sql db delete -g $RG -s $SQL -n ${DB}-restaurada --yes"
    ;;
  escalar)
    az appservice plan update -g "$RG" -n "$PLAN" --number-of-workers 2 -o table
    echo "Ahora hay 2 instancias. Recargue /api/salud varias veces: cambia el campo 'instancia'." ;;
  desescalar)
    az appservice plan update -g "$RG" -n "$PLAN" --number-of-workers 1 -o table ;;
  reiniciar)
    az webapp restart -g "$RG" -n "$WEB" && echo "Reiniciada. Los datos siguen intactos (están en Azure SQL y Blob)." ;;
  *) echo "Acción desconocida: $ACCION"; exit 1 ;;
esac
