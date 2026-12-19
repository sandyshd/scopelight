#!/usr/bin/env bash
# Deploy Scopelight to Azure at low cost:
#   Azure Container Apps (scales to zero) + Azure Database for PostgreSQL Flexible Server (Burstable B1ms)
#   + Azure Blob Storage for documents + Azure Container Registry (Basic) for the image.
#
# Run it from the project folder after `az login` (Azure Cloud Shell is already signed in):
#   bash deploy/azure-deploy.sh           first deploy, about 15-20 minutes. Safe to run again if a step fails.
#   bash deploy/azure-deploy.sh update    build the current code and roll it out
#
# The image is built with Docker on this computer when Docker is running, otherwise in Azure with
# ACR Tasks. Free trial, student and other credit-based subscriptions do not allow ACR Tasks: on those,
# run the script on a computer with Docker Desktop running.
#
# Optional settings, for example `LOCATION=centralus bash deploy/azure-deploy.sh`:
#   LOCATION       Azure region (default eastus)
#   APP            name of the app and prefix of its resources (default scopelight)
#   DEMO_PASSWORD  password for the demo accounts when they are first created (default: random, printed at the end)
#   SEED_DEMO      true (default) loads the fictional demo merchant on first start
#   BUILD          local (Docker on this computer) or acr (Azure); default: local when Docker is running
set -euo pipefail
export MSYS_NO_PATHCONV=1                          # Git Bash on Windows: pass arguments to az unchanged
az_() { az "$@" | tr -d '\r'; }                    # read az output without Windows line endings
rand() { openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | cut -c1-"$1"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

command -v az >/dev/null 2>&1 || die "Azure CLI not found. Install it from https://aka.ms/installazurecli, then run: az login"
command -v openssl >/dev/null 2>&1 || die "openssl not found. Use Azure Cloud Shell, Git Bash, macOS or Linux."
SUB_ID=$(az_ account show --query id -o tsv 2>/dev/null) || die "Not signed in to Azure. Run: az login"

APP=${APP:-scopelight}
LOCATION=${LOCATION:-eastus}
RG=${RG:-rg-$APP}
SUFFIX=${SUFFIX:-$(printf '%s' "$SUB_ID$APP" | { sha1sum 2>/dev/null || shasum; } | cut -c1-6)}
PG=${PG:-pg-$APP-$SUFFIX}
ACR=${ACR:-acr${APP//-/}$SUFFIX}
STORAGE=${STORAGE:-st${APP//-/}$SUFFIX}
ENV_NAME=${ENV_NAME:-cae-$APP}
SEED_DEMO=${SEED_DEMO:-true}
BUILD=${BUILD:-auto}
if [ "$BUILD" = auto ]; then
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then BUILD=local; else BUILD=acr; fi
fi
[ "$BUILD" = local ] || [ "$BUILD" = acr ] || die "BUILD must be local or acr"

echo "Subscription: $(az_ account show --query name -o tsv) ($SUB_ID)"
echo "Region: $LOCATION   Resource group: $RG   Image build: $BUILD"

build_image() {   # build the image from this folder and push it to the registry; sets IMAGE
  local tag; tag=$(date +%Y%m%d%H%M%S)
  IMAGE="$ACR.azurecr.io/$APP:$tag"
  if [ "$BUILD" = local ]; then
    echo "==> Building the image with Docker on this computer"
    docker build --platform linux/amd64 -t "$IMAGE" .
    az acr login -n "$ACR" --only-show-errors
    docker push "$IMAGE"
  else
    echo "==> Building the image in Azure (ACR Tasks)"
    az acr build -r "$ACR" -t "$APP:$tag" --platform linux/amd64 . || die "Azure could not build the image.
If the message above says TasksOperationsNotAllowed, this subscription does not allow builds in Azure.
Start Docker Desktop on your computer and run the same command there: it carries on where it stopped.
Or upgrade the subscription to pay-as-you-go and run it again."
  fi
}

if [ "${1:-}" = update ]; then
  build_image
  az containerapp update -g "$RG" -n "$APP" --image "$IMAGE" --only-show-errors -o none
  echo "Updated: https://$(az_ containerapp show -g "$RG" -n "$APP" --query properties.configuration.ingress.fqdn -o tsv)"
  exit 0
fi

echo "==> Resource providers"
for ns in Microsoft.App Microsoft.OperationalInsights Microsoft.ContainerRegistry Microsoft.DBforPostgreSQL Microsoft.Storage; do
  if [ "$(az_ provider show -n "$ns" --query registrationState -o tsv)" != Registered ]; then
    echo "    registering $ns (first time only, can take a few minutes)"
    az provider register -n "$ns" --wait
  fi
done

echo "==> Resource group $RG"
[ "$(az_ group exists -n "$RG")" = true ] || az group create -n "$RG" -l "$LOCATION" -o none

# On a re-run, keep the secrets the app already has
app_secret() { az_ containerapp secret show -g "$RG" -n "$APP" --secret-name "$1" --query value -o tsv 2>/dev/null || true; }
APP_EXISTS=false
if az containerapp show -g "$RG" -n "$APP" -o none 2>/dev/null; then APP_EXISTS=true; fi
DATABASE_URL="" JWT_SECRET=""
if [ "$APP_EXISTS" = true ]; then
  DATABASE_URL=$(app_secret db-url); JWT_SECRET=$(app_secret jwt-secret)
  DEMO_PASSWORD=${DEMO_PASSWORD:-$(app_secret demo-password)}
fi
JWT_SECRET=${JWT_SECRET:-$(openssl rand -hex 32)}
DEMO_PASSWORD=${DEMO_PASSWORD:-$(rand 16)}

echo "==> PostgreSQL Flexible Server $PG (Burstable B1ms, 32 GB)"
if az postgres flexible-server show -g "$RG" -n "$PG" -o none 2>/dev/null; then
  if [ -z "$DATABASE_URL" ]; then
    PG_PASSWORD=${PG_PASSWORD:-$(rand 24)Aa1}
    echo "    exists: setting a new admin password"
    az postgres flexible-server update -g "$RG" -n "$PG" --admin-password "$PG_PASSWORD" -o none
  fi
else
  PG_PASSWORD=${PG_PASSWORD:-$(rand 24)Aa1}
  echo "    creating, about 5-10 minutes"
  az postgres flexible-server create -g "$RG" -n "$PG" -l "$LOCATION" \
    --tier Burstable --sku-name Standard_B1ms --storage-size 32 --version 16 \
    --admin-user pciadmin --admin-password "$PG_PASSWORD" \
    --public-access 0.0.0.0 --yes -o none \
    || die "Could not create the database server in $LOCATION.
If Azure says this region is restricted or not accepting new servers for your subscription,
run the script again with another region, for example: LOCATION=centralus bash deploy/azure-deploy.sh"
fi
az postgres flexible-server db show -g "$RG" -s "$PG" -n pci -o none 2>/dev/null \
  || az postgres flexible-server db create -g "$RG" -s "$PG" -n pci -o none
# verify-full: the app checks the server certificate (Azure's roots are in Node's trusted store)
[ -n "$DATABASE_URL" ] || DATABASE_URL="postgresql://pciadmin:${PG_PASSWORD}@${PG}.postgres.database.azure.com:5432/pci?sslmode=verify-full"

echo "==> Storage account $STORAGE for documents"
az storage account show -g "$RG" -n "$STORAGE" -o none 2>/dev/null \
  || az storage account create -g "$RG" -n "$STORAGE" -l "$LOCATION" --sku Standard_LRS --kind StorageV2 \
       --min-tls-version TLS1_2 --allow-blob-public-access false --allow-shared-key-access true -o none
STORAGE_CONN=$(az_ storage account show-connection-string -g "$RG" -n "$STORAGE" --query connectionString -o tsv)

echo "==> Container registry $ACR"
az acr show -n "$ACR" -o none 2>/dev/null \
  || az acr create -g "$RG" -n "$ACR" -l "$LOCATION" --sku Basic --admin-enabled true -o none
build_image

echo "==> Container Apps environment $ENV_NAME"
az containerapp env show -g "$RG" -n "$ENV_NAME" -o none 2>/dev/null \
  || az containerapp env create -g "$RG" -n "$ENV_NAME" -l "$LOCATION" -o none

SECRETS=("db-url=$DATABASE_URL" "jwt-secret=$JWT_SECRET" "storage-conn=$STORAGE_CONN" "demo-password=$DEMO_PASSWORD")
ENV_VARS=(DATABASE_URL=secretref:db-url JWT_SECRET=secretref:jwt-secret AZURE_STORAGE_CONNECTION_STRING=secretref:storage-conn
          DEMO_PASSWORD=secretref:demo-password "SEED_DEMO=$SEED_DEMO")
if [ "$APP_EXISTS" = true ]; then
  echo "==> Updating container app $APP"
  az containerapp secret set -g "$RG" -n "$APP" --secrets "${SECRETS[@]}" --only-show-errors -o none
  az containerapp update -g "$RG" -n "$APP" --image "$IMAGE" --set-env-vars "${ENV_VARS[@]}" --only-show-errors -o none
else
  echo "==> Creating container app $APP"
  ACR_PW=$(az_ acr credential show -n "$ACR" --query "passwords[0].value" -o tsv)
  az containerapp create -g "$RG" -n "$APP" --environment "$ENV_NAME" --image "$IMAGE" \
    --registry-server "$ACR.azurecr.io" --registry-username "$ACR" --registry-password "$ACR_PW" \
    --target-port 8080 --ingress external --min-replicas 0 --max-replicas 1 --cpu 0.5 --memory 1.0Gi \
    --secrets "${SECRETS[@]}" --env-vars "${ENV_VARS[@]}" --only-show-errors -o none
fi

URL="https://$(az_ containerapp show -g "$RG" -n "$APP" --query properties.configuration.ingress.fqdn -o tsv)"
cat <<DONE

Deployed: $URL
Sign in as merchant@barclays.demo (or analyst@barclays.demo, qsa@auditco.demo, admin@scopelight.demo)
Demo password: $DEMO_PASSWORD
The first request after the app has been idle takes 20-40 seconds while it starts.
App log: az containerapp logs show -g $RG -n $APP --follow
DONE
