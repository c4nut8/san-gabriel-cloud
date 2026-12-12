// Centro de Salud San Gabriel — API + interfaz web
// Despliegue: Azure App Service (Linux, Node 22) · Azure SQL Database · Azure Blob Storage
// Telemetría: Application Insights (si existe APPLICATIONINSIGHTS_CONNECTION_STRING)
if (process.env.APPLICATIONINSIGHTS_CONNECTION_STRING) {
  require('applicationinsights').setup().setAutoCollectConsole(true, true).start();
}
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const config = require('./src/config');
const dbMod = require('./src/db');
const storage = require('./src/storage');
const { sembrar } = require('./src/db/seed');
const { requiereLogin, permitir } = require('./src/auth');
const { ErrorValidacion } = require('./src/validar');

function crearApp() {
  const app = express();
  app.set('trust proxy', 1);                       // detrás del balanceador de App Service
  app.use(helmet({ contentSecurityPolicy: { directives: { 'script-src': ["'self'"], 'img-src': ["'self'", 'data:', 'blob:'] } } }));
  app.use(express.json({ limit: '100kb' }));

  // Salud: usado por el Health Check de App Service para sacar instancias defectuosas del balanceo
  app.get('/api/salud', async (req, res) => {
    const t0 = Date.now();
    try {
      await dbMod.db.get('SELECT 1 AS ok');
      res.json({ estado: 'ok', bd: dbMod.db.driver, latencia_bd_ms: Date.now() - t0, instancia: config.instancia, hora: new Date().toISOString() });
    } catch (e) { res.status(503).json({ estado: 'error', detalle: e.message }); }
  });

  app.use('/api/auth', require('./src/routes/auth'));
  app.use('/api', requiereLogin);
  app.use('/api/pacientes', require('./src/routes/pacientes'));
  app.use('/api/citas', require('./src/routes/citas'));
  app.use('/api/atenciones', require('./src/routes/atenciones'));
  app.use('/api/adjuntos', require('./src/routes/adjuntos'));
  app.use('/api', require('./src/routes/catalogo'));
  app.get('/api/resumen', async (req, res, next) => {
    try {
      const d = dbMod.db;
      const n = async t => Number((await d.get(`SELECT COUNT(*) AS n FROM ${t}`)).n);
      res.json({ pacientes: await n('pacientes'), medicos: await n('medicos'), citas: await n('citas'),
        atenciones: await n('atenciones'), adjuntos: await n('adjuntos'), instancia: config.instancia });
    } catch (e) { next(e); }
  });
  app.use('/api/admin', permitir('ADMIN'), require('./src/routes/admin'));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

  app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));
  app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

  // Manejo centralizado de errores (no expone detalles internos)
  app.use((err, req, res, next) => {
    if (err instanceof ErrorValidacion) return res.status(400).json({ error: err.message });
    const msg = String(err.message || '');
    if (err.number === 2627 || err.number === 2601 || msg.includes('UNIQUE constraint'))
      return res.status(409).json({ error: 'Ya existe un registro con ese dato único (DNI, CMP, usuario o nombre)' });
    if (err.number === 547 || msg.includes('FOREIGN KEY'))
      return res.status(400).json({ error: 'Referencia inválida (paciente, médico o especialidad no existe)' });
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: `Archivo mayor a ${config.maxUploadMb} MB` });
    console.error('[error]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  });
  return app;
}

async function iniciar() {
  const db = await dbMod.iniciar();
  await sembrar(db);
  storage.iniciar();
  return crearApp();
}

if (require.main === module) {
  iniciar().then(app => {
    const srv = app.listen(config.port, () => console.log(`[app] San Gabriel escuchando en :${config.port} (bd=${config.dbDriver}, storage=${config.storageDriver})`));
    process.on('SIGTERM', () => srv.close(() => dbMod.db.cerrar().then(() => process.exit(0))));
  }).catch(e => { console.error('[app] no se pudo iniciar:', e); process.exit(1); });
}

module.exports = { iniciar };
