// Scopelight Container App (deployed by .github/workflows/app.yml on every release).
//
// Uses the shared resources created by infra/main.bicep: the application pipeline passes in
// that deployment's outputs plus the image to run. Secrets are Key Vault references resolved
// by the app's managed identity, so no secret value passes through this deployment.

targetScope = 'resourceGroup'

@description('Container App name (infra output containerAppName).')
param containerAppName string

@description('Azure region. Defaults to the resource group region.')
param location string = resourceGroup().location

@description('Resource ID of the Container Apps environment (infra output containerAppsEnvironmentId).')
param containerAppsEnvironmentId string

@description('Resource ID of the user-assigned identity (infra output identityId).')
param identityId string

@description('Registry login server (infra output registryLoginServer).')
param registryLoginServer string

@description('Key Vault URI, ending in / (infra output keyVaultUri).')
param keyVaultUri string

@description('Whether Key Vault holds a demo-password secret (infra output hasDemoPassword).')
param hasDemoPassword bool = false

@description('Blob container for documents (infra output documentsContainer).')
param documentsContainer string = 'documents'

@description('Full image reference, for example acrscopelightdev123456.azurecr.io/scopelight:<git sha>.')
param image string

@description('Load the fictional demo organisations and accounts when the database has no users.')
param seedDemo bool = false

@description('Minimum replicas. 0 scales to zero when idle (cold start of 20-40 seconds).')
@minValue(0)
param minReplicas int = 0

@description('Maximum replicas.')
@minValue(1)
param maxReplicas int = 1

@description('vCPU per replica, as a string: 0.25, 0.5, 0.75, 1.0 ...')
param cpu string = '0.5'

@description('Memory per replica; must match the vCPU (0.5 vCPU = 1Gi).')
param memory string = '1Gi'

param tags object = {}

var baseSecrets = [
  { name: 'database-url', keyVaultUrl: '${keyVaultUri}secrets/database-url', identity: identityId }
  { name: 'jwt-secret', keyVaultUrl: '${keyVaultUri}secrets/jwt-secret', identity: identityId }
  { name: 'storage-connection-string', keyVaultUrl: '${keyVaultUri}secrets/storage-connection-string', identity: identityId }
]
var demoSecrets = hasDemoPassword ? [{ name: 'demo-password', keyVaultUrl: '${keyVaultUri}secrets/demo-password', identity: identityId }] : []

var baseEnv = [
  { name: 'DATABASE_URL', secretRef: 'database-url' }
  { name: 'JWT_SECRET', secretRef: 'jwt-secret' }
  { name: 'AZURE_STORAGE_CONNECTION_STRING', secretRef: 'storage-connection-string' }
  { name: 'AZURE_STORAGE_CONTAINER', value: documentsContainer }
  { name: 'SEED_DEMO', value: seedDemo ? 'true' : 'false' }
]
var demoEnv = hasDemoPassword ? [{ name: 'DEMO_PASSWORD', secretRef: 'demo-password' }] : []

resource containerApp 'Microsoft.App/containerApps@2024-03-01' = {
  name: containerAppName
  location: location
  tags: tags
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: { '${identityId}': {} }
  }
  properties: {
    managedEnvironmentId: containerAppsEnvironmentId
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: {
        external: true
        targetPort: 8080
        transport: 'auto'
        allowInsecure: false
      }
      registries: [
        { server: registryLoginServer, identity: identityId }
      ]
      secrets: concat(baseSecrets, demoSecrets)
    }
    template: {
      containers: [
        {
          name: 'app'
          image: image
          resources: {
            cpu: json(cpu)
            memory: memory
          }
          env: concat(baseEnv, demoEnv)
          probes: [
            {
              // Migrations (and the optional seed) run before the server listens.
              type: 'Startup'
              httpGet: { path: '/api/health', port: 8080 }
              initialDelaySeconds: 10
              periodSeconds: 15
              failureThreshold: 10
              timeoutSeconds: 5
            }
            {
              type: 'Readiness'
              httpGet: { path: '/api/health', port: 8080 }
              periodSeconds: 15
              failureThreshold: 3
              timeoutSeconds: 5
            }
            {
              type: 'Liveness'
              tcpSocket: { port: 8080 }
              periodSeconds: 30
              failureThreshold: 3
            }
          ]
        }
      ]
      scale: {
        minReplicas: minReplicas
        maxReplicas: maxReplicas
        rules: [
          { name: 'http', http: { metadata: { concurrentRequests: '50' } } }
        ]
      }
    }
  }
}

output url string = 'https://${containerApp.properties.configuration.ingress.fqdn}'
output latestRevision string = containerApp.properties.latestRevisionName
