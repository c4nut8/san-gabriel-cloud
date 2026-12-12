// =====================================================================
//  Centro de Salud San Gabriel — Infraestructura como código (Bicep)
//  Despliega: App Service (Linux, Node 22) + Azure SQL Database (oferta
//  gratuita, serverless) + Blob Storage + Key Vault + Application Insights
//  + alertas. Ámbito: grupo de recursos.
// =====================================================================
targetScope = 'resourceGroup'

@description('Región. En Azure for Students debe ser una de las regiones permitidas por la política de la suscripción.')
param location string = resourceGroup().location

@description('Prefijo corto para nombrar recursos (minúsculas, sin espacios).')
@maxLength(10)
param prefijo string = 'sangabriel'

@description('Plan de App Service. B1 = recomendado (Always On, health check). S1 habilita autoescalado.')
@allowed(['F1', 'B1', 'S1'])
param appServiceSku string = 'B1'

@description('Número de instancias de la aplicación (escalado horizontal). B1 admite hasta 3.')
@minValue(1)
@maxValue(3)
param instancias int = 1

@description('Usuario administrador de Azure SQL.')
param sqlAdminUser string = 'sgadmin'

@secure()
@description('Contraseña del administrador de Azure SQL (se guarda en Key Vault).')
param sqlAdminPassword string

@secure()
@description('Secreto para firmar los tokens JWT de la aplicación.')
param jwtSecret string

@secure()
@description('Contraseña inicial del usuario "admin" de la aplicación.')
param appAdminPassword string

@description('Cargar datos de prueba ficticios (médicos, pacientes, citas).')
param cargarDatosDemo bool = true

@description('Correo para alertas (opcional). Vacío = alertas sin notificación por correo.')
param correoAlertas string = ''

@description('Crear presupuesto mensual con alertas de costo (requiere que la suscripción admita Cost Management).')
param crearPresupuesto bool = false

@description('Monto del presupuesto mensual en USD.')
param presupuestoUSD int = 15

param fechaInicioPresupuesto string = '${utcNow('yyyy-MM')}-01'

var sufijo = uniqueString(resourceGroup().id)
var nombres = {
  logs: 'log-${prefijo}-${sufijo}'
  appi: 'appi-${prefijo}-${sufijo}'
  storage: take('st${prefijo}${sufijo}', 24)
  sqlServer: 'sql-${prefijo}-${sufijo}'
  sqlDb: 'sangabrieldb'
  keyVault: take('kv-${prefijo}-${sufijo}', 24)
  plan: 'asp-${prefijo}-${sufijo}'
  web: 'app-${prefijo}-${sufijo}'
}
var etiquetas = {
  proyecto: 'CS-San-Gabriel'
  curso: 'Cloud Computing UNDC 2026-II'
  entorno: 'demo'
}

// ---------------- Monitoreo ----------------
resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: nombres.logs
  location: location
  tags: etiquetas
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 30
    workspaceCapping: { dailyQuotaGb: 1 }          // tope diario para controlar costos
  }
}

resource appi 'Microsoft.Insights/components@2020-02-02' = {
  name: nombres.appi
  location: location
  kind: 'web'
  tags: etiquetas
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: logs.id
  }
}

// ---------------- Almacenamiento (adjuntos) ----------------
resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: nombres.storage
  location: location
  tags: etiquetas
  kind: 'StorageV2'
  sku: { name: 'Standard_LRS' }
  properties: {
    accessTier: 'Hot'
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    allowBlobPublicAccess: false                  // nada es público
    allowSharedKeyAccess: false                   // solo identidades de Entra ID (sin claves)
    defaultToOAuthAuthentication: true
  }
}

resource blobSvc 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: storage
  name: 'default'
  properties: {
    isVersioningEnabled: true                     // versiones anteriores recuperables
    deleteRetentionPolicy: { enabled: true, days: 14 }          // papelera de blobs
    containerDeleteRetentionPolicy: { enabled: true, days: 14 } // papelera de contenedores
  }
}

resource contenedor 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobSvc
  name: 'adjuntos'
  properties: { publicAccess: 'None' }
}

// Optimización de costos: archivos poco consultados pasan a nivel "Cool"
resource cicloVida 'Microsoft.Storage/storageAccounts/managementPolicies@2023-05-01' = {
  parent: storage
  name: 'default'
  properties: {
    policy: {
      rules: [
        {
          name: 'adjuntos-a-cool'
          enabled: true
          type: 'Lifecycle'
          definition: {
            filters: { blobTypes: ['blockBlob'], prefixMatch: ['adjuntos/'] }
            actions: {
              baseBlob: { tierToCool: { daysAfterModificationGreaterThan: 30 } }
              version: { delete: { daysAfterCreationGreaterThan: 90 } }
            }
          }
        }
      ]
    }
  }
}

// ---------------- Base de datos ----------------
resource sqlServer 'Microsoft.Sql/servers@2023-08-01-preview' = {
  name: nombres.sqlServer
  location: location
  tags: etiquetas
  properties: {
    administratorLogin: sqlAdminUser
    administratorLoginPassword: sqlAdminPassword
    minimalTlsVersion: '1.2'
    publicNetworkAccess: 'Enabled'
    version: '12.0'
  }
}

// Solo servicios de Azure (App Service) pueden conectarse; no se abre a Internet.
resource sqlFwAzure 'Microsoft.Sql/servers/firewallRules@2023-08-01-preview' = {
  parent: sqlServer
  name: 'AllowAllWindowsAzureIps'
  properties: { startIpAddress: '0.0.0.0', endIpAddress: '0.0.0.0' }
}

// Nivel Basic (5 DTU, 2 GB): la oferta gratuita no está disponible en la única
// región donde la suscripción Azure for Students permite crear Azure SQL (chilecentral).
resource sqlDb 'Microsoft.Sql/servers/databases@2023-08-01-preview' = {
  parent: sqlServer
  name: nombres.sqlDb
  location: location
  tags: etiquetas
  sku: { name: 'Basic', tier: 'Basic', capacity: 5 }
  properties: {
    maxSizeBytes: 2147483648                       // 2 GB
    requestedBackupStorageRedundancy: 'Local'
    zoneRedundant: false
  }
}

// Respaldo: restauración a un punto en el tiempo (PITR) de 7 días
resource sqlPitr 'Microsoft.Sql/servers/databases/backupShortTermRetentionPolicies@2023-08-01-preview' = {
  parent: sqlDb
  name: 'default'
  properties: { retentionDays: 7 }
}

// ---------------- Secretos ----------------
resource kv 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: nombres.keyVault
  location: location
  tags: etiquetas
  properties: {
    tenantId: subscription().tenantId
    sku: { family: 'A', name: 'standard' }
    enableRbacAuthorization: true
    enableSoftDelete: true
    softDeleteRetentionInDays: 7
    publicNetworkAccess: 'Enabled'
  }
}

resource secSql 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: kv
  name: 'sql-password'
  properties: { value: sqlAdminPassword }
}
resource secJwt 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: kv
  name: 'jwt-secret'
  properties: { value: jwtSecret }
}
resource secAdmin 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: kv
  name: 'app-admin-password'
  properties: { value: appAdminPassword }
}

// ---------------- Cómputo (App Service) ----------------
resource plan 'Microsoft.Web/serverfarms@2023-12-01' = {
  name: nombres.plan
  location: location
  tags: etiquetas
  kind: 'linux'
  sku: { name: appServiceSku, capacity: appServiceSku == 'F1' ? 1 : instancias }
  properties: { reserved: true }
}

resource web 'Microsoft.Web/sites@2023-12-01' = {
  name: nombres.web
  location: location
  tags: etiquetas
  kind: 'app,linux'
  identity: { type: 'SystemAssigned' }             // Identidad administrada (sin credenciales en código)
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    clientAffinityEnabled: false                    // la app no guarda sesión en memoria -> balanceo libre
    siteConfig: {
      linuxFxVersion: 'NODE|22-lts'
      appCommandLine: 'npm start'
      alwaysOn: appServiceSku != 'F1'
      healthCheckPath: appServiceSku == 'F1' ? null : '/api/salud'
      minTlsVersion: '1.2'
      ftpsState: 'Disabled'
      http20Enabled: true
      appSettings: [
        { name: 'DB_DRIVER', value: 'mssql' }
        { name: 'SQL_SERVER', value: sqlServer.properties.fullyQualifiedDomainName }
        { name: 'SQL_DATABASE', value: nombres.sqlDb }
        { name: 'SQL_USER', value: sqlAdminUser }
        { name: 'SQL_PASSWORD', value: '@Microsoft.KeyVault(SecretUri=${secSql.properties.secretUri})' }
        { name: 'JWT_SECRET', value: '@Microsoft.KeyVault(SecretUri=${secJwt.properties.secretUri})' }
        { name: 'ADMIN_PASSWORD', value: '@Microsoft.KeyVault(SecretUri=${secAdmin.properties.secretUri})' }
        { name: 'STORAGE_DRIVER', value: 'azure' }
        { name: 'STORAGE_ACCOUNT_NAME', value: storage.name }
        { name: 'STORAGE_CONTAINER', value: 'adjuntos' }
        { name: 'SEED_DEMO', value: string(cargarDatosDemo) }
        { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: appi.properties.ConnectionString }
        { name: 'SCM_DO_BUILD_DURING_DEPLOYMENT', value: 'true' }
        { name: 'WEBSITE_HEALTHCHECK_MAXPINGFAILURES', value: '3' }
      ]
    }
  }
}

// ---------------- Permisos mínimos (RBAC) para la identidad de la app ----------------
var rolBlobContributor = 'ba92f5b4-2d11-453d-a403-e96b0029c9fe'   // Storage Blob Data Contributor
var rolKvSecretsUser = '4633458b-17de-408a-b874-0445c86b69e6'     // Key Vault Secrets User

resource raBlob 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage.id, web.id, rolBlobContributor)
  scope: storage
  properties: {
    principalId: web.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', rolBlobContributor)
  }
}

resource raKv 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(kv.id, web.id, rolKvSecretsUser)
  scope: kv
  properties: {
    principalId: web.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', rolKvSecretsUser)
  }
}

// ---------------- Escalabilidad: autoescalado (solo plan S1) ----------------
resource autoescala 'Microsoft.Insights/autoscalesettings@2022-10-01' = if (appServiceSku == 'S1') {
  name: 'autoscale-${nombres.plan}'
  location: location
  tags: etiquetas
  properties: {
    enabled: true
    targetResourceUri: plan.id
    profiles: [
      {
        name: 'por-cpu'
        capacity: { minimum: '1', maximum: '3', default: '1' }
        rules: [
          {
            metricTrigger: { metricName: 'CpuPercentage', metricResourceUri: plan.id, timeGrain: 'PT1M', statistic: 'Average', timeWindow: 'PT5M', timeAggregation: 'Average', operator: 'GreaterThan', threshold: 70 }
            scaleAction: { direction: 'Increase', type: 'ChangeCount', value: '1', cooldown: 'PT5M' }
          }
          {
            metricTrigger: { metricName: 'CpuPercentage', metricResourceUri: plan.id, timeGrain: 'PT1M', statistic: 'Average', timeWindow: 'PT10M', timeAggregation: 'Average', operator: 'LessThan', threshold: 30 }
            scaleAction: { direction: 'Decrease', type: 'ChangeCount', value: '1', cooldown: 'PT10M' }
          }
        ]
      }
    ]
  }
}

// ---------------- Alertas ----------------
resource grupoAccion 'Microsoft.Insights/actionGroups@2023-01-01' = if (!empty(correoAlertas)) {
  name: 'ag-${prefijo}'
  location: 'global'
  tags: etiquetas
  properties: {
    groupShortName: 'sangabriel'
    enabled: true
    emailReceivers: [ { name: 'responsable', emailAddress: correoAlertas, useCommonAlertSchema: true } ]
  }
}

resource alerta5xx 'Microsoft.Insights/metricAlerts@2018-03-01' = {
  name: 'alerta-errores-5xx'
  location: 'global'
  tags: etiquetas
  properties: {
    description: 'Más de 5 errores HTTP 5xx en 5 minutos'
    severity: 2
    enabled: true
    scopes: [ web.id ]
    evaluationFrequency: 'PT1M'
    windowSize: 'PT5M'
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [ { name: 'http5xx', metricName: 'Http5xx', operator: 'GreaterThan', threshold: 5, timeAggregation: 'Total', criterionType: 'StaticThresholdCriterion' } ]
    }
    actions: empty(correoAlertas) ? [] : [ { actionGroupId: grupoAccion.id } ]
  }
}

resource alertaSalud 'Microsoft.Insights/metricAlerts@2018-03-01' = if (appServiceSku != 'F1') {
  name: 'alerta-health-check'
  location: 'global'
  tags: etiquetas
  properties: {
    description: 'El health check de la aplicación cae por debajo de 100 %'
    severity: 1
    enabled: true
    scopes: [ web.id ]
    evaluationFrequency: 'PT1M'
    windowSize: 'PT5M'
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [ { name: 'salud', metricName: 'HealthCheckStatus', operator: 'LessThan', threshold: 100, timeAggregation: 'Average', criterionType: 'StaticThresholdCriterion' } ]
    }
    actions: empty(correoAlertas) ? [] : [ { actionGroupId: grupoAccion.id } ]
  }
}

// ---------------- Costos: presupuesto con alertas ----------------
resource presupuesto 'Microsoft.Consumption/budgets@2023-11-01' = if (crearPresupuesto && !empty(correoAlertas)) {
  name: 'presupuesto-${prefijo}'
  properties: {
    category: 'Cost'
    amount: presupuestoUSD
    timeGrain: 'Monthly'
    timePeriod: { startDate: fechaInicioPresupuesto }
    notifications: {
      al50: { enabled: true, operator: 'GreaterThan', threshold: 50, thresholdType: 'Actual', contactEmails: [ correoAlertas ] }
      al80: { enabled: true, operator: 'GreaterThan', threshold: 80, thresholdType: 'Forecasted', contactEmails: [ correoAlertas ] }
    }
  }
}

// ---------------- Salidas ----------------
output urlApp string = 'https://${web.properties.defaultHostName}'
output nombreWebApp string = web.name
output servidorSql string = sqlServer.properties.fullyQualifiedDomainName
output nombreSqlServer string = sqlServer.name
output baseDatos string = nombres.sqlDb
output cuentaStorage string = storage.name
output keyVault string = kv.name
output appInsights string = appi.name
