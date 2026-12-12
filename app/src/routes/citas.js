const express = require('express');
const { permitir, auditar } = require('../auth');
const { validar, reglas: R } = require('../validar');
const r = express.Router();
const db = () => require('../db').db;

const ESTADOS = ['PROGRAMADA', 'ATENDIDA', 'CANCELADA', 'NO_ASISTIO'];

function sumarDia(fecha) {
  const d = new Date(fecha + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// Listar citas por fecha y/o médico. Un médico solo ve su propia agenda.
r.get('/', async (req, res, next) => {
  try {
    const cond = [], p = {};
    if (req.query.fecha) {
      if (R.fecha(req.query.fecha) !== true) return res.status(400).json({ error: 'Fecha inválida' });
      cond.push('c.fecha_hora >= @desde AND c.fecha_hora < @hasta');
      p.desde = `${req.query.fecha}T00:00`; p.hasta = `${sumarDia(req.query.fecha)}T00:00`;
    }
    const medico = req.user.rol === 'MEDICO' ? req.user.medico_id : req.query.medico_id;
    if (medico) { cond.push('c.medico_id = @medico'); p.medico = Number(medico); }
    if (req.query.estado && ESTADOS.includes(req.query.estado)) { cond.push('c.estado = @estado'); p.estado = req.query.estado; }
    const d = db();
    const filas = await d.all(`SELECT c.*, pa.dni, pa.nombres AS paciente_nombres, pa.apellidos AS paciente_apellidos,
        m.nombres AS medico_nombres, m.apellidos AS medico_apellidos, e.nombre AS especialidad
      FROM citas c JOIN pacientes pa ON pa.id = c.paciente_id JOIN medicos m ON m.id = c.medico_id
      JOIN especialidades e ON e.id = m.especialidad_id
      ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''} ORDER BY c.fecha_hora ${d.limite(200)}`, p);
    res.json(filas);
  } catch (e) { next(e); }
});

// Registrar cita (evita cruce de horario del médico o del paciente)
r.post('/', permitir('ADMIN', 'RECEPCION'), async (req, res, next) => {
  try {
    const datos = validar(req.body, { paciente_id: R.entero, medico_id: R.entero, fecha_hora: R.fechaHora, motivo: R.opcional(250) });
    datos.paciente_id = Number(datos.paciente_id); datos.medico_id = Number(datos.medico_id);
    const medico = await db().get('SELECT activo FROM medicos WHERE id = @id', { id: datos.medico_id });
    if (!medico || !medico.activo) return res.status(400).json({ error: 'El médico no existe o está inactivo' });
    const cruce = await db().get(`SELECT id FROM citas WHERE fecha_hora = @fecha_hora AND estado = 'PROGRAMADA'
      AND (medico_id = @medico_id OR paciente_id = @paciente_id)`, datos);
    if (cruce) return res.status(409).json({ error: 'Ya existe una cita programada en ese horario para el médico o el paciente' });
    const id = await db().insert('citas', { ...datos, estado: 'PROGRAMADA' });
    await auditar(req, 'CREAR', 'citas', id);
    res.status(201).json({ id, ...datos, estado: 'PROGRAMADA' });
  } catch (e) { next(e); }
});

// Administrar cita: reprogramar o cambiar estado (cancelar, no asistió...)
r.patch('/:id', permitir('ADMIN', 'RECEPCION', 'MEDICO'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const actual = await db().get('SELECT * FROM citas WHERE id = @id', { id });
    if (!actual) return res.status(404).json({ error: 'Cita no encontrada' });
    if (req.user.rol === 'MEDICO' && actual.medico_id !== req.user.medico_id)
      return res.status(403).json({ error: 'La cita no pertenece a su agenda' });
    const { estado, fecha_hora } = req.body || {};
    if (estado && !ESTADOS.includes(estado)) return res.status(400).json({ error: 'Estado inválido' });
    if (fecha_hora && R.fechaHora(fecha_hora) !== true) return res.status(400).json({ error: 'Fecha y hora inválidas' });
    if (fecha_hora && req.user.rol === 'MEDICO') return res.status(403).json({ error: 'Solo recepción reprograma citas' });
    if (fecha_hora) {
      const cruce = await db().get(`SELECT id FROM citas WHERE fecha_hora = @f AND estado = 'PROGRAMADA' AND id <> @id
        AND (medico_id = @m OR paciente_id = @p)`, { f: fecha_hora, id, m: actual.medico_id, p: actual.paciente_id });
      if (cruce) return res.status(409).json({ error: 'Horario ocupado' });
    }
    await db().run(`UPDATE citas SET estado = COALESCE(@estado, estado), fecha_hora = COALESCE(@fecha_hora, fecha_hora)
      WHERE id = @id`, { estado: estado || null, fecha_hora: fecha_hora || null, id });
    await auditar(req, 'ACTUALIZAR', 'citas', id, JSON.stringify(req.body));
    res.json(await db().get('SELECT * FROM citas WHERE id = @id', { id }));
  } catch (e) { next(e); }
});

module.exports = r;
