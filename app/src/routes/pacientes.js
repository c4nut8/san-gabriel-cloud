const express = require('express');
const { permitir, auditar } = require('../auth');
const { validar, reglas: R } = require('../validar');
const r = express.Router();
const db = () => require('../db').db;

const esquema = {
  dni: R.dni, nombres: R.texto(80), apellidos: R.texto(80), fecha_nacimiento: R.fecha, sexo: R.sexo,
  telefono: R.opcional(15), direccion: R.opcional(200), seguro: R.opcional(30),
};

// Consultar / buscar pacientes (por DNI, nombres o apellidos)
r.get('/', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    const d = db();
    const filas = q
      ? await d.all(`SELECT * FROM pacientes WHERE dni LIKE @q OR apellidos LIKE @q OR nombres LIKE @q
                     ORDER BY apellidos, nombres ${d.limite(50)}`, { q: `%${q}%` })
      : await d.all(`SELECT * FROM pacientes ORDER BY id DESC ${d.limite(50)}`);
    res.json(filas);
  } catch (e) { next(e); }
});

r.get('/:id', async (req, res, next) => {
  try {
    const p = await db().get('SELECT * FROM pacientes WHERE id = @id', { id: Number(req.params.id) });
    p ? res.json(p) : res.status(404).json({ error: 'Paciente no encontrado' });
  } catch (e) { next(e); }
});

// Registrar paciente
r.post('/', permitir('ADMIN', 'RECEPCION'), async (req, res, next) => {
  try {
    const datos = validar(req.body, esquema);
    const id = await db().insert('pacientes', datos);
    await auditar(req, 'CREAR', 'pacientes', id, datos.dni);
    res.status(201).json({ id, ...datos });
  } catch (e) { next(e); }
});

// Actualizar paciente
r.put('/:id', permitir('ADMIN', 'RECEPCION'), async (req, res, next) => {
  try {
    const datos = validar(req.body, esquema);
    const { changes } = await db().run(`UPDATE pacientes SET dni=@dni, nombres=@nombres, apellidos=@apellidos,
      fecha_nacimiento=@fecha_nacimiento, sexo=@sexo, telefono=@telefono, direccion=@direccion, seguro=@seguro
      WHERE id=@id`, { ...datos, id: Number(req.params.id) });
    if (!changes) return res.status(404).json({ error: 'Paciente no encontrado' });
    await auditar(req, 'ACTUALIZAR', 'pacientes', Number(req.params.id));
    res.json({ id: Number(req.params.id), ...datos });
  } catch (e) { next(e); }
});

// Historial de atenciones de un paciente (con adjuntos y citas)
r.get('/:id/historial', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const d = db();
    const paciente = await d.get('SELECT * FROM pacientes WHERE id = @id', { id });
    if (!paciente) return res.status(404).json({ error: 'Paciente no encontrado' });
    const atenciones = await d.all(`SELECT a.*, m.nombres AS medico_nombres, m.apellidos AS medico_apellidos,
        e.nombre AS especialidad
      FROM atenciones a JOIN medicos m ON m.id = a.medico_id JOIN especialidades e ON e.id = m.especialidad_id
      WHERE a.paciente_id = @id ORDER BY a.fecha DESC`, { id });
    const adjuntos = await d.all(`SELECT j.id, j.atencion_id, j.nombre_original, j.content_type, j.tamano, j.subido_en
      FROM adjuntos j JOIN atenciones a ON a.id = j.atencion_id WHERE a.paciente_id = @id`, { id });
    for (const a of atenciones) a.adjuntos = adjuntos.filter(j => j.atencion_id === a.id);
    const citas = await d.all(`SELECT c.*, m.nombres AS medico_nombres, m.apellidos AS medico_apellidos
      FROM citas c JOIN medicos m ON m.id = c.medico_id WHERE c.paciente_id = @id ORDER BY c.fecha_hora DESC`, { id });
    await auditar(req, 'VER_HISTORIAL', 'pacientes', id);
    res.json({ paciente, atenciones, citas });
  } catch (e) { next(e); }
});

module.exports = r;
