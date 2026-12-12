const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const config = require('../config');
const storage = require('../storage');
const { permitir, auditar } = require('../auth');
const { validar, reglas: R } = require('../validar');
const r = express.Router();
const db = () => require('../db').db;

const TIPOS = ['application/pdf', 'image/jpeg', 'image/png'];
const subida = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1 },
  fileFilter: (req, f, cb) => cb(null, TIPOS.includes(f.mimetype)),
});

// Registrar atención médica (con observaciones y signos vitales de prueba)
r.post('/', permitir('ADMIN', 'MEDICO'), async (req, res, next) => {
  try {
    const datos = validar(req.body, {
      paciente_id: R.entero, cita_id: v => v == null || v === '' || R.entero(v), fecha: R.fechaHora,
      motivo: R.texto(250), diagnostico: R.opcional(250), observaciones: R.opcional(1000), tratamiento: R.opcional(1000),
      peso_kg: R.numeroOpc(0.5, 400), talla_cm: R.numeroOpc(20, 250), presion: R.opcional(10), temperatura: R.numeroOpc(30, 45),
    });
    let medico_id = req.user.rol === 'MEDICO' ? req.user.medico_id : Number(req.body.medico_id);
    if (!medico_id) return res.status(400).json({ error: 'medico_id requerido' });
    for (const k of ['paciente_id', 'cita_id', 'peso_kg', 'talla_cm', 'temperatura']) if (datos[k] != null) datos[k] = Number(datos[k]);
    if (datos.cita_id) {
      const c = await db().get('SELECT * FROM citas WHERE id = @id', { id: datos.cita_id });
      if (!c || c.paciente_id !== datos.paciente_id) return res.status(400).json({ error: 'La cita no corresponde al paciente' });
      if (req.user.rol === 'MEDICO' && c.medico_id !== medico_id) return res.status(403).json({ error: 'La cita no es de su agenda' });
    }
    const id = await db().insert('atenciones', { ...datos, medico_id });
    if (datos.cita_id) await db().run(`UPDATE citas SET estado = 'ATENDIDA' WHERE id = @id`, { id: datos.cita_id });
    await auditar(req, 'CREAR', 'atenciones', id);
    res.status(201).json({ id, ...datos, medico_id });
  } catch (e) { next(e); }
});

// Subir adjunto a Blob Storage (PDF/JPG/PNG)
r.post('/:id/adjuntos', permitir('ADMIN', 'MEDICO'), subida.single('archivo'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!req.file) return res.status(400).json({ error: `Adjunte un PDF, JPG o PNG (máx. ${config.maxUploadMb} MB)` });
    const a = await db().get('SELECT paciente_id, medico_id FROM atenciones WHERE id = @id', { id });
    if (!a) return res.status(404).json({ error: 'Atención no encontrada' });
    const limpio = req.file.originalname.replace(/[^\w.\-]+/g, '_').slice(-100);
    const blob = `pacientes/${a.paciente_id}/atenciones/${id}/${crypto.randomUUID()}-${limpio}`;
    await storage.subir(blob, req.file.buffer, req.file.mimetype);
    const adjId = await db().insert('adjuntos', {
      atencion_id: id, nombre_original: req.file.originalname.slice(0, 200), blob_nombre: blob,
      content_type: req.file.mimetype, tamano: req.file.size,
    });
    await auditar(req, 'SUBIR_ADJUNTO', 'adjuntos', adjId, blob);
    res.status(201).json({ id: adjId, nombre_original: req.file.originalname, tamano: req.file.size });
  } catch (e) { next(e); }
});

module.exports = r;
