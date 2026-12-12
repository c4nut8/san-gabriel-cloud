// Autenticación (JWT) y autorización por roles: ADMIN, RECEPCION, MEDICO.
const jwt = require('jsonwebtoken');
const config = require('./config');

function firmar(u) {
  return jwt.sign({ sub: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, medico_id: u.medico_id || null },
    config.jwtSecret, { expiresIn: config.jwtExpira });
}

function requiereLogin(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No autenticado' });
  try { req.user = jwt.verify(token, config.jwtSecret); next(); }
  catch { return res.status(401).json({ error: 'Sesión inválida o expirada' }); }
}

const permitir = (...roles) => (req, res, next) =>
  roles.includes(req.user?.rol) ? next() : res.status(403).json({ error: 'No tiene permiso para esta acción' });

async function auditar(req, accion, entidad, entidad_id, detalle) {
  try {
    await db().insert('auditoria', {
      usuario: req.user?.usuario || null, accion, entidad: entidad || null,
      entidad_id: entidad_id || null, detalle: detalle ? String(detalle).slice(0, 300) : null,
      ip: (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].slice(0, 60),
    });
  } catch (e) { console.error('[auditoria]', e.message); }
}

// db se resuelve en tiempo de ejecución (después de iniciar la BD)
function db() { return require('./db').db; }

module.exports = { firmar, requiereLogin, permitir, auditar };
