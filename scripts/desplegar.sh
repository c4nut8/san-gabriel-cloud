#!/usr/bin/env bash
# =====================================================================
# Despliegue completo en Azure — ejecutar en Azure Cloud Shell (Bash)
# Uso:  bash scripts/desplegar.sh <region> [grupo-de-recursos] [correo-alertas]
# Ej.:  bash scripts/desplegar.sh eastus2 rg-sangabriel tucorreo@undc.edu.pe
# =====================================================================
set -euo pipefail
cd "$(dirname "$0")/.."

REGION="${1:-}"
RG="${2:-rg-sangabriel}"
CORREO="${3:-}"

if [[ -z "$REGION" ]]; then
  echo "Indique la región. Regiones permitidas por la política de su suscripción (Azure for Students):"
  az policy assignment list --query "[?contains(to_string(parameters), 'listOfAllowedLocations')].parameters.listOfAllowedLocations.value" -o tsv 2>/dev/null \
    || echo "  (revise Portal > Policy > Assignments > 'Allowed resource deployment regions')"
  exit 1
fi

echo "==> Suscripción activa: $(az account show --query name -o tsv)"
echo "==> Registrando proveedores de recursos (solo la primera vez)"
for p in Microsoft.Web Microsoft.Sql Microsoft.Storage Microsoft.KeyVault Microsoft.Insights Microsoft.OperationalInsights; do
  az provider register --namespace "$p" >/dev/null
done

echo "==> Creando grupo de recursos $RG en $REGION"
az group create -n "$RG" -l "$REGION" --tags proyecto=CS-San-Gabriel -o none

# Secretos generados aleatoriamente: nunca quedan escritos en el código
SQL_PASS="Sg$(openssl rand -hex 12)#A1"
JWT_SECRET="$(openssl rand -base64 48)"
ADMIN_PASS="Adm$(openssl rand -hex 4)#2026"

echo "==> Validando plantilla Bicep"
az deployment group validate -g "$RG" -f infra/main.bicep -p infra/main.parameters.json \
  -p location="$REGION" sqlAdminPassword="$SQL_PASS" jwtSecret="$JWT_SECRET" appAdminPassword="$ADMIN_PASS" \
     correoAlertas="$CORREO" -o none

echo "==> Desplegando infraestructura (5-10 minutos)"
az deployment group create -g "$RG" -n "sangabriel-$(date +%Y%m%d%H%M)" -f infra/main.bicep -p infra/main.parameters.json \
  -p location="$REGION" sqlAdminPassword="$SQL_PASS" jwtSecret="$JWT_SECRET" appAdminPassword="$ADMIN_PASS" \
     correoAlertas="$CORREO" --query properties.outputs -o json > salidas.json
cat salidas.json

WEB=$(jq -r .nombreWebApp.value salidas.json)
URL=$(jq -r .urlApp.value salidas.json)

echo "==> Empaquetando la aplicación"
rm -f app.zip
(cd app && zip -qr ../app.zip . -x "node_modules/*" "data/*" "test/*")

echo "==> Publicando código en App Service ($WEB)"
az webapp deploy -g "$RG" -n "$WEB" --src-path app.zip --type zip --timeout 600 -o none
az webapp restart -g "$RG" -n "$WEB" -o none   # aplica las referencias a Key Vault

echo "==> Esperando que la aplicación responda (la BD serverless puede tardar en despertar)"
for i in $(seq 1 30); do
  if curl -fsS "$URL/api/salud" 2>/dev/null; then echo; break; fi
  sleep 10
done

umask 077
cat > credenciales.txt <<CRED
URL de la aplicación : $URL
Usuario admin        : admin
Contraseña admin     : $ADMIN_PASS
Usuarios de prueba   : recepcion / dra.quispe / dr.torres  (contraseña Demo#2026)
(Las contraseñas de SQL y JWT están solo en Key Vault)
CRED
echo
echo "==> Listo. Datos de acceso guardados en $(pwd)/credenciales.txt (solo lectura para usted)."
cat credenciales.txt
