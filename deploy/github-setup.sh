#!/usr/bin/env bash
# One-time setup so the GitHub Actions workflows can deploy Scopelight to Azure.
# Run once per environment, after `az login` and `gh auth login`, from the project folder:
#
#   bash deploy/github-setup.sh dev
#   bash deploy/github-setup.sh prod
#
# It creates or reuses:
#   - the resource group (default rg-scopelight-<env>) and the Azure resource providers the app needs
#   - an Entra app registration "github-scopelight-<env>" that GitHub signs in as with OIDC
#     (federated credential for this repository's <env> environment: no client secret is stored anywhere)
#   - role assignments on the resource group only: Contributor, plus Role Based Access Control
#     Administrator limited to granting AcrPull and Key Vault Secrets User (what infra/main.bicep assigns)
#   - the GitHub environment <env> with its variables and secrets. Secrets that already exist are kept;
#     new ones are generated randomly and sent straight to GitHub without being shown.
#
# Optional settings, for example `LOCATION=centralus bash deploy/github-setup.sh dev`:
#   LOCATION    Azure region of the resource group (default eastus)
#   APP         application name (default scopelight)
#   RG          resource group (default rg-<APP>-<env>)
#   SEED_DEMO   true (default) loads the fictional demo organisations on first start
#   POSTGRES_LOCATION  region for the database server only, if the subscription cannot create one in LOCATION
#   REPO        GitHub repository owner/name (default: the current repository)
#
# Needs: Azure CLI, GitHub CLI, openssl. Permissions: create app registrations in Entra ID, and
# Owner (or User Access Administrator + Contributor) on the subscription. Safe to run again.
set -euo pipefail
export MSYS_NO_PATHCONV=1                          # Git Bash on Windows: pass arguments to az unchanged
az_() { az "$@" | tr -d '\r'; }                    # read az output without Windows line endings
rand() { openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | cut -c1-"$1"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }
winpath() { if command -v cygpath >/dev/null 2>&1; then cygpath -w "$1"; else printf '%s' "$1"; fi; }

ENV_NAME=${1:-}
case "$ENV_NAME" in dev|test|prod) ;; *) die "Usage: bash deploy/github-setup.sh <dev|test|prod>";; esac

command -v az >/dev/null 2>&1 || die "Azure CLI not found: https://aka.ms/installazurecli"
command -v gh >/dev/null 2>&1 || die "GitHub CLI not found: https://cli.github.com"
command -v openssl >/dev/null 2>&1 || die "openssl not found. Use Git Bash, macOS, Linux or Azure Cloud Shell."
SUB_ID=$(az_ account show --query id -o tsv 2>/dev/null) || die "Not signed in to Azure. Run: az login"
TENANT_ID=$(az_ account show --query tenantId -o tsv)
gh auth status >/dev/null 2>&1 || die "Not signed in to GitHub. Run: gh auth login"

APP=${APP:-scopelight}
LOCATION=${LOCATION:-eastus}
RG=${RG:-rg-$APP-$ENV_NAME}
SEED_DEMO=${SEED_DEMO:-true}
REPO=${REPO:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}
AAD_APP_NAME="github-$APP-$ENV_NAME"

echo "Subscription: $(az_ account show --query name -o tsv) ($SUB_ID)"
echo "Repository:   $REPO   Environment: $ENV_NAME"
echo "Resource group: $RG ($LOCATION)"

echo "==> Resource providers"
for ns in Microsoft.App Microsoft.OperationalInsights Microsoft.ContainerRegistry Microsoft.DBforPostgreSQL \
          Microsoft.Storage Microsoft.KeyVault Microsoft.ManagedIdentity; do
  if [ "$(az_ provider show -n "$ns" --query registrationState -o tsv)" != Registered ]; then
    echo "    registering $ns (first time only, can take a few minutes)"
    az provider register -n "$ns" --wait
  fi
done

echo "==> Resource group $RG"
[ "$(az_ group exists -n "$RG")" = true ] || az group create -n "$RG" -l "$LOCATION" --tags app="$APP" environment="$ENV_NAME" -o none
RG_ID=$(az_ group show -n "$RG" --query id -o tsv)

echo "==> Entra app registration $AAD_APP_NAME"
CLIENT_ID=$(az_ ad app list --display-name "$AAD_APP_NAME" --query "[0].appId" -o tsv)
if [ -z "$CLIENT_ID" ]; then
  CLIENT_ID=$(az_ ad app create --display-name "$AAD_APP_NAME" --query appId -o tsv)
  echo "    created ($CLIENT_ID)"
fi
SP_ID=$(az_ ad sp list --filter "appId eq '$CLIENT_ID'" --query "[0].id" -o tsv)
[ -n "$SP_ID" ] || SP_ID=$(az_ ad sp create --id "$CLIENT_ID" --query id -o tsv)

# GitHub puts "repo:<owner>/<repo>" at the start of the token subject, or, for repositories that use
# immutable subjects, "repo:<owner>@<owner id>/<repo>@<repo id>". Trust both forms, so the setup keeps
# working if the repository's setting changes.
SUB_PREFIX=$(gh api "repos/$REPO/actions/oidc/customization/sub" -q '.sub_claim_prefix // empty' 2>/dev/null | tr -d '\r' || true)
add_federated() {   # add_federated <credential name> <subject>
  if [ -z "$(az_ ad app federated-credential list --id "$CLIENT_ID" --query "[?subject=='$2'].name" -o tsv)" ]; then
    echo "==> Federated credential for $2"
    local fc_file; fc_file=$(mktemp)
    cat > "$fc_file" <<JSON
{
  "name": "$1",
  "issuer": "https://token.actions.githubusercontent.com",
  "subject": "$2",
  "description": "GitHub Actions, $REPO, environment $ENV_NAME",
  "audiences": ["api://AzureADTokenExchange"]
}
JSON
    az ad app federated-credential create --id "$CLIENT_ID" --parameters "@$(winpath "$fc_file")" -o none
    rm -f "$fc_file"
  fi
}
add_federated "github-$ENV_NAME" "repo:$REPO:environment:$ENV_NAME"
if [ -n "$SUB_PREFIX" ] && [ "$SUB_PREFIX" != "repo:$REPO" ]; then
  add_federated "github-$ENV_NAME-immutable" "$SUB_PREFIX:environment:$ENV_NAME"
fi

echo "==> Role assignments on $RG"
assign() {   # assign <role> [condition]
  if [ "$(az_ role assignment list --assignee "$SP_ID" --scope "$RG_ID" --role "$1" --query "length(@)" -o tsv)" = 0 ]; then
    if [ -n "${2:-}" ]; then
      az role assignment create --assignee-object-id "$SP_ID" --assignee-principal-type ServicePrincipal \
        --role "$1" --scope "$RG_ID" --condition "$2" --condition-version 2.0 -o none
    else
      az role assignment create --assignee-object-id "$SP_ID" --assignee-principal-type ServicePrincipal \
        --role "$1" --scope "$RG_ID" -o none
    fi
    echo "    $1"
  fi
}
assign Contributor
# May only grant or remove AcrPull (7f951dda...) and Key Vault Secrets User (4633458b...)
ALLOWED_ROLES="7f951dda-4ed3-4680-a7ca-43fe172d538d, 4633458b-17de-408a-b874-0445c86b69e6"
CONDITION="((!(ActionMatches{'Microsoft.Authorization/roleAssignments/write'})) OR (@Request[Microsoft.Authorization/roleAssignments:RoleDefinitionId] ForAnyOfAnyValues:GuidEquals {$ALLOWED_ROLES})) AND ((!(ActionMatches{'Microsoft.Authorization/roleAssignments/delete'})) OR (@Resource[Microsoft.Authorization/roleAssignments:RoleDefinitionId] ForAnyOfAnyValues:GuidEquals {$ALLOWED_ROLES}))"
assign "Role Based Access Control Administrator" "$CONDITION"

echo "==> GitHub environment $ENV_NAME"
gh api -X PUT "repos/$REPO/environments/$ENV_NAME" --silent
if [ "$ENV_NAME" = prod ]; then
  # Ask for approval before anything is deployed to prod (needs a public repo or a paid GitHub plan)
  ME=$(gh api user -q .id)
  printf '{"reviewers":[{"type":"User","id":%s}]}' "$ME" \
    | gh api -X PUT "repos/$REPO/environments/$ENV_NAME" --input - --silent 2>/dev/null \
    && echo "    required reviewer: you" \
    || echo "    could not add a required reviewer (GitHub plan); add protection rules in Settings > Environments"
fi

setvar() { gh variable set "$1" --env "$ENV_NAME" --repo "$REPO" --body "$2"; }
setvar AZURE_CLIENT_ID "$CLIENT_ID"
setvar AZURE_TENANT_ID "$TENANT_ID"
setvar AZURE_SUBSCRIPTION_ID "$SUB_ID"
setvar AZURE_RESOURCE_GROUP "$RG"
setvar APP_NAME "$APP"
setvar SEED_DEMO "$SEED_DEMO"
[ -z "${POSTGRES_LOCATION:-}" ] || setvar POSTGRES_LOCATION "$POSTGRES_LOCATION"

EXISTING=$(gh secret list --env "$ENV_NAME" --repo "$REPO" --json name -q '.[].name' | tr -d '\r')
has_secret() { printf '%s\n' "$EXISTING" | grep -qx "$1"; }
setsecret() { printf '%s' "$2" | gh secret set "$1" --env "$ENV_NAME" --repo "$REPO"; }
has_secret POSTGRES_ADMIN_PASSWORD || setsecret POSTGRES_ADMIN_PASSWORD "$(rand 24)Aa1"
has_secret JWT_SECRET || setsecret JWT_SECRET "$(openssl rand -hex 32)"
NEW_DEMO_PASSWORD=""
if ! has_secret DEMO_PASSWORD; then
  NEW_DEMO_PASSWORD=$(rand 16)
  setsecret DEMO_PASSWORD "$NEW_DEMO_PASSWORD"
fi

cat <<DONE

Done. GitHub environment '$ENV_NAME' of $REPO can now deploy to $RG.
Next:
  1. Commit and push the workflows, then run "Infrastructure" for $ENV_NAME (first run about 10-15 minutes).
  2. Run "Application" for $ENV_NAME. Its summary shows the app URL.
DONE
if [ -n "$NEW_DEMO_PASSWORD" ]; then
  echo
  echo "Demo accounts password (shown once, stored as the DEMO_PASSWORD secret): $NEW_DEMO_PASSWORD"
fi
