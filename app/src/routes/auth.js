const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { firmar, requiereLogin, auditar } = require('../auth');
const r = express.Router();
const db = () => require('../db').db;

// Limita intentos de inicio de sesión (protección contra fuerza bruta)
const limiteLogin = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Demasiados intentos. Espere 15 minutos.' } });

r.post('/login', limiteLogin, async (req, res, next) => {
  try {
    const { usuario, password } = req.body || {};
    if (!usuario || !password) return res.status(400).json({ error: 'Usuario y contraseña requeridos' });
    const u = await db().get('SELECT * FROM usuarios WHERE usuario = @usuario', { usuario: String(usuario) });
    if (!u || !u.activo || !bcrypt.compareSync(String(password), u.password_hash)) {
      await auditar({ headers: req.headers, socket: req.socket, user: { usuario: String(usuario).slice(0, 40) } }, 'LOGIN_FALLIDO');
      return res.status(401).json({ error: 'Credenciales incorrectas' });
    }
    req.user = u;
    await auditar(req, 'LOGIN', 'usuarios', u.id);
    res.json({ token: firmar(u), usuario: { usuario: u.usuario, nombre: u.nombre, rol: u.rol, medico_id: u.medico_id } });
  } catch (e) { next(e); }
});

r.get('/yo', requiereLogin, (req, res) => res.json(req.user));

module.exports = r;
