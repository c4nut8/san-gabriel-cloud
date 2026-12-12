// Capa de acceso a datos con dos controladores:
//  - mssql : Azure SQL Database (producción en la nube)
//  - sqlite: base local en archivo/memoria (desarrollo y pruebas automáticas)
// Las consultas usan parámetros con nombre (@param) para evitar inyección SQL.
const fs = require('fs');
const path = require('path');
const config = require('../config');

let impl;

function esperar(ms) { return new Promise(r => setTimeout(r, ms)); }

// Azure SQL no convierte 'AAAA-MM-DDTHH:MM' a DATETIME2 de forma fiable: se envía 'AAAA-MM-DD HH:MM:SS'.
function normalizarFecha(v) {
  if (v === undefined) return null;
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(v)) {
    const [f, h] = v.split('T');
    return `${f} ${h.length === 5 ? h + ':00' : h}`;
  }
  return v;
}

// ---------- Azure SQL ----------
async function crearMssql() {
  const sql = require('mssql');
  const pool = new sql.ConnectionPool({
    server: config.sql.server,
    database: config.sql.database,
    user: config.sql.user,
    password: config.sql.password,
    options: { encrypt: true, trustServerCertificate: false },
    pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
    connectionTimeout: 60000,   // la BD serverless puede estar en pausa y tardar en "despertar"
    requestTimeout: 30000,
  });

  // Reintentos con espera exponencial: la base serverless (oferta gratuita) se
  // pausa automáticamente y responde con error 40613 mientras se reanuda.
  for (let intento = 1; ; intento++) {
    try { await pool.connect(); break; }
    catch (e) {
      if (intento >= 6) throw e;
      const ms = Math.min(2000 * 2 ** (intento - 1), 30000);
      console.warn(`[db] conexión fallida (intento ${intento}): ${e.message}. Reintento en ${ms} ms`);
      await esperar(ms);
    }
  }

  async function ejecutar(texto, params = {}) {
    const req = pool.request();
    for (const [k, v] of Object.entries(params)) req.input(k, normalizarFecha(v));
    const r = await req.query(texto);
    return r;
  }
  return {
    driver: 'mssql',
    async all(texto, params) { return (await ejecutar(texto, params)).recordset || []; },
    async get(texto, params) { return ((await ejecutar(texto, params)).recordset || [])[0]; },
    async run(texto, params) { const r = await ejecutar(texto, params); return { changes: r.rowsAffected?.[0] || 0 }; },
    async insert(tabla, datos) {
      const cols = Object.keys(datos);
      const r = await ejecutar(
        `INSERT INTO ${tabla} (${cols.join(',')}) OUTPUT INSERTED.id VALUES (${cols.map(c => '@' + c).join(',')})`, datos);
      return r.recordset[0].id;
    },
    limite(n) { return `OFFSET 0 ROWS FETCH NEXT ${Number(n)} ROWS ONLY`; },
    async ejecutarScript(texto) {
      for (const lote of texto.split(/^\s*GO\s*$/mi).map(s => s.trim()).filter(Boolean)) await pool.request().batch(lote);
    },
    async cerrar() { await pool.close(); },
  };
}

// ---------- SQLite (local) ----------
async function crearSqlite() {
  const { DatabaseSync } = require('node:sqlite');
  if (config.sqlitePath !== ':memory:') fs.mkdirSync(path.dirname(config.sqlitePath), { recursive: true });
  const db = new DatabaseSync(config.sqlitePath);
  db.exec('PRAGMA foreign_keys = ON;');
  const norm = (params = {}) => {
    const o = {};
    for (const [k, v] of Object.entries(params)) o['@' + k] = v === undefined ? null : (typeof v === 'boolean' ? (v ? 1 : 0) : v);
    return o;
  };
  // Solo pasamos los parámetros que aparecen en la consulta (SQLite es estricto).
  const filtrar = (texto, params) => {
    const usados = new Set((texto.match(/@\w+/g) || []));
    return Object.fromEntries(Object.entries(norm(params)).filter(([k]) => usados.has(k)));
  };
  return {
    driver: 'sqlite',
    async all(texto, params) { return db.prepare(texto).all(filtrar(texto, params)); },
    async get(texto, params) { return db.prepare(texto).get(filtrar(texto, params)); },
    async run(texto, params) { const r = db.prepare(texto).run(filtrar(texto, params)); return { changes: Number(r.changes) }; },
    async insert(tabla, datos) {
      const cols = Object.keys(datos);
      const t = `INSERT INTO ${tabla} (${cols.join(',')}) VALUES (${cols.map(c => '@' + c).join(',')})`;
      return Number(db.prepare(t).run(norm(datos)).lastInsertRowid);
    },
    limite(n) { return `LIMIT ${Number(n)}`; },
    async ejecutarScript(texto) { db.exec(texto); },
    async cerrar() { db.close(); },
  };
}

async function iniciar() {
  impl = config.dbDriver === 'sqlite' ? await crearSqlite() : await crearMssql();
  const esquema = fs.readFileSync(path.join(__dirname, `schema.${impl.driver}.sql`), 'utf8');
  await impl.ejecutarScript(esquema);
  return impl;
}

module.exports = {
  iniciar,
  get db() { if (!impl) throw new Error('BD no iniciada'); return impl; },
};
