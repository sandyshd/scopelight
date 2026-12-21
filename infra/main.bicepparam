// Parameters for infra/main.bicep. Values come from environment variables, which the infra
// workflow sets from the GitHub environment's variables and secrets (see .github/workflows/infra.yml).
using 'main.bicep'

param appName = readEnvironmentVariable('APP_NAME', 'scopelight')
param environmentName = readEnvironmentVariable('ENVIRONMENT_NAME')
// location is not set: resources go in the resource group's region.
// POSTGRES_LOCATION puts only the database server in another region; empty: the same region.
param postgresLocation = readEnvironmentVariable('POSTGRES_LOCATION', '')
param postgresAvailabilityZone = readEnvironmentVariable('POSTGRES_ZONE', '')

param postgresAdminPassword = readEnvironmentVariable('POSTGRES_ADMIN_PASSWORD')
param jwtSecret = readEnvironmentVariable('JWT_SECRET')
param demoPassword = readEnvironmentVariable('DEMO_PASSWORD', '')

param postgresSkuName = readEnvironmentVariable('POSTGRES_SKU', 'Standard_B1ms')
param postgresTier = readEnvironmentVariable('POSTGRES_TIER', 'Burstable')
