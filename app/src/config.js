// Configuración centralizada. En Azure, los secretos llegan como App Settings
// que apuntan a Azure Key Vault (referencias @Microsoft.KeyVault(...)).
const env = process.env;

module.exports = {
  port: Number(env.PORT || 3000),
  dbDriver: env.DB_DRIVER || 'mssql',            // 'mssql' (Azure SQL) | 'sqlite' (desarrollo/pruebas)
  sqlitePath: env.SQLITE_PATH || './data/local.db',
  sql: {
    server: env.SQL_SERVER,                       // p.ej. sql-sangabriel-xxxx.database.windows.net
    database: env.SQL_DATABASE || 'sangabrieldb',
    user: env.SQL_USER,
    password: env.SQL_PASSWORD,                   // viene de Key Vault
  },
  storageDriver: env.STORAGE_DRIVER || 'azure',   // 'azure' (Blob Storage) | 'local'
  storageAccount: env.STORAGE_ACCOUNT_NAME,
  storageContainer: env.STORAGE_CONTAINER || 'adjuntos',
  localStoragePath: env.LOCAL_STORAGE_PATH || './data/blobs',
  jwtSecret: env.JWT_SECRET || 'solo-para-desarrollo-cambiar',
  jwtExpira: env.JWT_EXPIRES || '8h',
  adminPassword: env.ADMIN_PASSWORD || 'Admin#2026',
  seedDemo: (env.SEED_DEMO || 'false').toLowerCase() === 'true',
  maxUploadMb: Number(env.MAX_UPLOAD_MB || 5),
  instancia: env.WEBSITE_INSTANCE_ID ? env.WEBSITE_INSTANCE_ID.slice(0, 8) : 'local',
};
