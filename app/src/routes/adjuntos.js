const express = require('express');
const storage = require('../storage');
const { auditar } = require('../auth');
const r = express.Router();
const db = () => require('../db').db;

// Descargar adjunto desde Blob Storage (pasa por la API: el contenedor es privado)
r.get('/:id', async (req, res, next) => {
  try {
    const j = await db().get('SELECT * FROM adjuntos WHERE id = @id', { id: Number(req.params.id) });
    if (!j) return res.status(404).json({ error: 'Adjunto no encontrado' });
    const flujo = await storage.descargar(j.blob_nombre);
    await auditar(req, 'DESCARGAR_ADJUNTO', 'adjuntos', j.id);
    res.setHeader('Content-Type', j.content_type);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(j.nombre_original)}"`);
    flujo.on('error', next).pipe(res);
  } catch (e) { next(e); }
});

module.exports = r;
