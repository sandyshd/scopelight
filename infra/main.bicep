// Scopelight shared infrastructure (deployed by .github/workflows/infra.yml).
//
// Creates everything the application needs except the Container App itself, which the
// application pipeline deploys with infra/app.bicep so that image roll-outs never touch infra:
//   Log Analytics, Container Apps environment, Container Registry, PostgreSQL Flexible Server,
//   Storage account (documents), Key Vault (app secrets) and the app's user-assigned identity.
//
// Deploy into an existing resource group, always in Incremental mode (the default): Complete mode
// would delete the Container App that the application pipeline owns.

targetScope = 'resourceGroup'

@description('Short application name, used as the prefix of every resource name.')
@minLength(3)
@maxLength(12)
param appName string = 'scopelight'

@description('Environment name, for example dev or prod.')
@allowed(['dev', 'test', 'prod'])
param environmentName string

@description('Azure region. Defaults to the resource group region.')
param location string = resourceGroup().location

@description('Region for the PostgreSQL server, when it must differ from location (some subscriptions may not create PostgreSQL servers in every region). Empty: same as location.')
param postgresLocation string = ''

@description('Availability zone for the PostgreSQL server, for example 1. Empty: Azure chooses. Pin one when a region offers the SKU only in some zones.')
param postgresAvailabilityZone string = ''

@description('PostgreSQL administrator login.')
param postgresAdminLogin string = 'pciadmin'

@description('PostgreSQL administrator password.')
@secure()
param postgresAdminPassword string

@description('Secret used to sign session tokens (JWT). Use 32+ random characters.')
@secure()
param jwtSecret string

@description('Optional password for the demo accounts created when SEED_DEMO is true. Empty: the app default is used.')
@secure()
param demoPassword string = ''

@description('PostgreSQL compute SKU.')
param postgresSkuName string = 'Standard_B1ms'

@description('PostgreSQL compute tier.')
@allowed(['Burstable', 'GeneralPurpose', 'MemoryOptimized'])
param postgresTier string = 'Burstable'

@description('PostgreSQL storage size in GB. 32 matches the Azure free account allowance.')
param postgresStorageGb int = 32

@description('Let PostgreSQL storage grow when nearly full. Off by default outside prod, so storage stays within the free 32 GiB; when full, the server turns read-only instead of growing.')
param postgresStorageAutoGrow bool = environmentName == 'prod'

@description('Days of log retention in Log Analytics.')
param logRetentionDays int = 30

param tags object = {}

var isProd = environmentName == 'prod'
var pgLocation = empty(postgresLocation) ? location : postgresLocation
var suffix = take(uniqueString(resourceGroup().id, appName, environmentName), 6)
var compactName = toLower(replace(appName, '-', ''))
var allTags = union({ app: appName, environment: environmentName, managedBy: 'bicep' }, tags)

var names = {
  logAnalytics: 'log-${appName}-${environmentName}'
  containerEnv: 'cae-${appName}-${environmentName}'
  identity: 'id-${appName}-${environmentName}'
  registry: 'acr${compactName}${environmentName}${suffix}'
  postgres: 'pg-${appName}-${environmentName}-${suffix}'
  storage: take('st${compactName}${environmentName}${suffix}', 24)
  keyVault: take('kv${compactName}${environmentName}${suffix}', 24)
  containerApp: '${appName}-${environmentName}'
}

var databaseName = 'pci'
var documentsContainer = 'documents'

// Built-in role definition IDs
var roles = {
  acrPull: '7f951dda-4ed3-4680-a7ca-43fe172d538d'
  keyVaultSecretsUser: '4633458b-17de-408a-b874-0445c86b69e6'
}

// ---------- Monitoring ----------
resource logAnalytics 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: names.logAnalytics
  location: location
  tags: allTags
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: logRetentionDays
  }
}

// ---------- Identity used by the Container App ----------
resource appIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: names.identity
  location: location
  tags: allTags
}

// ---------- Container registry (pull by managed identity, no admin user) ----------
resource registry 'Microsoft.ContainerRegistry/registries@2023-07-01' = {
  name: names.registry
  location: location
  tags: allTags
  sku: { name: 'Basic' }
  properties: {
    adminUserEnabled: false
    publicNetworkAccess: 'Enabled'
  }
}

resource acrPullAssignment 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(registry.id, appIdentity.id, roles.acrPull)
  scope: registry
  properties: {
    principalId: appIdentity.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.acrPull)
  }
}

// ---------- PostgreSQL Flexible Server ----------
resource postgres 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: names.postgres
  location: pgLocation
  tags: allTags
  sku: {
    name: postgresSkuName
    tier: postgresTier
  }
  properties: {
    version: '16'
    availabilityZone: empty(postgresAvailabilityZone) ? null : postgresAvailabilityZone
    administratorLogin: postgresAdminLogin
    administratorLoginPassword: postgresAdminPassword
    authConfig: {
      passwordAuth: 'Enabled'
      activeDirectoryAuth: 'Disabled'
    }
    storage: {
      storageSizeGB: postgresStorageGb
      autoGrow: postgresStorageAutoGrow ? 'Enabled' : 'Disabled'
    }
    backup: {
      backupRetentionDays: isProd ? 35 : 7
      geoRedundantBackup: 'Disabled'
    }
    highAvailability: { mode: 'Disabled' }
    network: { publicNetworkAccess: 'Enabled' }
  }
}

// Allows connections from Azure services (Container Apps on the consumption plan have no fixed outbound IP).
// TLS is enforced by the server (require_secure_transport) and verified by the app (sslmode=verify-full).
resource postgresAllowAzure 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2024-08-01' = {
  parent: postgres
  name: 'AllowAllAzureServicesAndResourcesWithinAzureIps'
  properties: {
    startIpAddress: '0.0.0.0'
    endIpAddress: '0.0.0.0'
  }
}

resource database 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2024-08-01' = {
  parent: postgres
  name: databaseName
  properties: {
    charset: 'UTF8'
    collation: 'en_US.utf8'
  }
}

// ---------- Storage for uploaded documents ----------
resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: names.storage
  location: location
  tags: allTags
  sku: { name: isProd ? 'Standard_ZRS' : 'Standard_LRS' }
  kind: 'StorageV2'
  properties: {
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    allowBlobPublicAccess: false
    allowSharedKeyAccess: true // the app authenticates with a connection string held in Key Vault
    accessTier: 'Hot'
  }
}

resource blobService 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: storage
  name: 'default'
  properties: {
    deleteRetentionPolicy: { enabled: true, days: 14 }
    containerDeleteRetentionPolicy: { enabled: true, days: 14 }
  }
}

resource documents 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobService
  name: documentsContainer
  properties: { publicAccess: 'None' }
}

// ---------- Key Vault holding the application secrets ----------
resource keyVault 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: names.keyVault
  location: location
  tags: allTags
  properties: {
    tenantId: subscription().tenantId
    sku: { family: 'A', name: 'standard' }
    enableRbacAuthorization: true
    enableSoftDelete: true
    softDeleteRetentionInDays: isProd ? 90 : 7
    enablePurgeProtection: isProd ? true : null // cannot be turned off once on
    publicNetworkAccess: 'Enabled'
  }
}

resource kvSecretsUserAssignment 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(keyVault.id, appIdentity.id, roles.keyVaultSecretsUser)
  scope: keyVault
  properties: {
    principalId: appIdentity.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.keyVaultSecretsUser)
  }
}

var databaseUrl = 'postgresql://${postgresAdminLogin}:${uriComponent(postgresAdminPassword)}@${postgres.properties.fullyQualifiedDomainName}:5432/${databaseName}?sslmode=verify-full'
var storageConnection = 'DefaultEndpointsProtocol=https;AccountName=${storage.name};AccountKey=${storage.listKeys().keys[0].value};EndpointSuffix=${environment().suffixes.storage}'

resource secretDatabaseUrl 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: keyVault
  name: 'database-url'
  properties: { value: databaseUrl, contentType: 'text/plain' }
  dependsOn: [database]
}

resource secretJwt 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: keyVault
  name: 'jwt-secret'
  properties: { value: jwtSecret, contentType: 'text/plain' }
}

resource secretStorage 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: keyVault
  name: 'storage-connection-string'
  properties: { value: storageConnection, contentType: 'text/plain' }
}

resource secretDemoPassword 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = if (!empty(demoPassword)) {
  parent: keyVault
  name: 'demo-password'
  properties: { value: demoPassword, contentType: 'text/plain' }
}

// ---------- Container Apps environment ----------
resource containerEnv 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: names.containerEnv
  location: location
  tags: allTags
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logAnalytics.properties.customerId
        sharedKey: logAnalytics.listKeys().primarySharedKey
      }
    }
    zoneRedundant: false
  }
}

// ---------- Outputs read by the application pipeline ----------
output containerAppName string = names.containerApp
output containerAppsEnvironmentId string = containerEnv.id
output identityId string = appIdentity.id
output registryName string = registry.name
output registryLoginServer string = registry.properties.loginServer
output keyVaultName string = keyVault.name
output keyVaultUri string = keyVault.properties.vaultUri
#disable-next-line outputs-should-not-contain-secrets // only says whether the secret exists, never its value
output hasDemoPassword bool = !empty(demoPassword)
output documentsContainer string = documentsContainer
output postgresServerName string = postgres.name
output storageAccountName string = storage.name
