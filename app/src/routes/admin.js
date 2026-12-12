// Gestión de usuarios y bitácora de auditoría (solo ADMIN)
const express = require('express');
const bcrypt = require('bcryptjs');
const { auditar } = require('../auth');
const { validar, reglas: R } = require('../validar');
const r = express.Router();
const db = () => require('../db').db;

r.get('/usuarios', async (req, res, next) => {
  try {
    res.json(await db().all(`SELECT u.id, u.usuario, u.nombre, u.rol, u.medico_id, u.activo, u.creado_en
      FROM usuarios u ORDER BY u.usuario`));
  } catch (e) { next(e); }
});

r.post('/usuarios', async (req, res, next) => {
  try {
    const d = validar(req.body, {
      usuario: v => /^[a-z0-9._]{3,40}$/.test(v) || 'Usuario: 3-40 caracteres (a-z, 0-9, punto, guion bajo)',
      nombre: R.texto(120),
      password: v => (typeof v === 'string' && v.length >= 8 && /\d/.test(v) && /[A-Za-z]/.test(v)) || 'Contraseña: mínimo 8 caracteres con letras y números',
      rol: v => ['ADMIN', 'RECEPCION', 'MEDICO'].includes(v) || 'Rol inválido',
    });
    const medico_id = d.rol === 'MEDICO' ? Number(req.body.medico_id) : null;
    if (d.rol === 'MEDICO' && !medico_id) return res.status(400).json({ error: 'Un usuario MÉDICO debe vincularse a un médico' });
    const id = await db().insert('usuarios', {
      usuario: d.usuario, nombre: d.nombre, rol: d.rol, medico_id, password_hash: bcrypt.hashSync(d.password, 10),
    });
    await auditar(req, 'CREAR', 'usuarios', id, d.usuario);
    res.status(201).json({ id, usuario: d.usuario, nombre: d.nombre, rol: d.rol, medico_id });
  } catch (e) { next(e); }
});

r.patch('/usuarios/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (id === req.user.sub && req.body.activo === false) return res.status(400).json({ error: 'No puede desactivarse a sí mismo' });
    const { changes } = await db().run('UPDATE usuarios SET activo = @activo WHERE id = @id', { activo: req.body.activo ? 1 : 0, id });
    if (!changes) return res.status(404).json({ error: 'Usuario no encontrado' });
    await auditar(req, req.body.activo ? 'ACTIVAR' : 'DESACTIVAR', 'usuarios', id);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

r.get('/auditoria', async (req, res, next) => {
  try {
    const d = db();
    res.json(await d.all(`SELECT * FROM auditoria ORDER BY id DESC ${d.limite(100)}`));
  } catch (e) { next(e); }
});


module.exports = r;
