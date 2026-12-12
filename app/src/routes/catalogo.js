// Médicos y especialidades (gestión: solo ADMIN; consulta: todos los roles)
const express = require('express');
const { permitir, auditar } = require('../auth');
const { validar, reglas: R } = require('../validar');
const r = express.Router();
const db = () => require('../db').db;

r.get('/especialidades', async (req, res, next) => {
  try { res.json(await db().all('SELECT * FROM especialidades ORDER BY nombre')); } catch (e) { next(e); }
});

r.post('/especialidades', permitir('ADMIN'), async (req, res, next) => {
  try {
    const datos = validar(req.body, { nombre: R.texto(80), descripcion: R.opcional(250) });
    const id = await db().insert('especialidades', datos);
    await auditar(req, 'CREAR', 'especialidades', id);
    res.status(201).json({ id, ...datos });
  } catch (e) { next(e); }
});

r.get('/medicos', async (req, res, next) => {
  try {
    res.json(await db().all(`SELECT m.*, e.nombre AS especialidad FROM medicos m
      JOIN especialidades e ON e.id = m.especialidad_id ORDER BY m.apellidos`));
  } catch (e) { next(e); }
});

const esquemaMedico = {
  dni: R.dni, nombres: R.texto(80), apellidos: R.texto(80), cmp: R.texto(10), especialidad_id: R.entero,
  telefono: R.opcional(15), email: R.opcional(120),
};

r.post('/medicos', permitir('ADMIN'), async (req, res, next) => {
  try {
    const datos = validar(req.body, esquemaMedico);
    datos.especialidad_id = Number(datos.especialidad_id);
    const id = await db().insert('medicos', { ...datos, activo: true });
    await auditar(req, 'CREAR', 'medicos', id);
    res.status(201).json({ id, ...datos, activo: true });
  } catch (e) { next(e); }
});

r.put('/medicos/:id', permitir('ADMIN'), async (req, res, next) => {
  try {
    const datos = validar(req.body, esquemaMedico);
    datos.especialidad_id = Number(datos.especialidad_id);
    const activo = req.body.activo === false || req.body.activo === 0 ? 0 : 1;
    const { changes } = await db().run(`UPDATE medicos SET dni=@dni, nombres=@nombres, apellidos=@apellidos, cmp=@cmp,
      especialidad_id=@especialidad_id, telefono=@telefono, email=@email, activo=@activo WHERE id=@id`,
      { ...datos, activo, id: Number(req.params.id) });
    if (!changes) return res.status(404).json({ error: 'Médico no encontrado' });
    await auditar(req, 'ACTUALIZAR', 'medicos', Number(req.params.id));
    res.json({ id: Number(req.params.id), ...datos, activo });
  } catch (e) { next(e); }
});

module.exports = r;
