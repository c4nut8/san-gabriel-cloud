// Pruebas funcionales de la API (node --test). Usan SQLite en memoria y disco local.
process.env.DB_DRIVER = 'sqlite';
process.env.SQLITE_PATH = ':memory:';
process.env.STORAGE_DRIVER = 'local';
process.env.LOCAL_STORAGE_PATH = require('os').tmpdir() + '/sg-test-blobs';
process.env.SEED_DEMO = 'true';
process.env.ADMIN_PASSWORD = 'Admin#2026';

const test = require('node:test');
const assert = require('node:assert');
const { iniciar } = require('../server');

let base, srv;
const tokens = {};
async function api(ruta, { token, ...o } = {}) {
  const h = { ...(o.headers || {}) };
  if (token) h.Authorization = 'Bearer ' + token;
  if (o.body && !(o.body instanceof FormData)) { h['Content-Type'] = 'application/json'; o.body = JSON.stringify(o.body); }
  const r = await fetch(base + '/api' + ruta, { ...o, headers: h });
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, body: ct.includes('json') ? await r.json() : await r.text() };
}

test.before(async () => {
  const app = await iniciar();
  await new Promise(res => { srv = app.listen(0, res); });
  base = `http://127.0.0.1:${srv.address().port}`;
});
test.after(() => srv.close());

test('salud del servicio', async () => {
  const r = await api('/salud');
  assert.equal(r.status, 200); assert.equal(r.body.estado, 'ok');
});

test('seguridad: sin token -> 401; credenciales erróneas -> 401', async () => {
  assert.equal((await api('/pacientes')).status, 401);
  assert.equal((await api('/auth/login', { method: 'POST', body: { usuario: 'admin', password: 'mal' } })).status, 401);
});

test('login de los tres roles', async () => {
  for (const [u, p] of [['admin', 'Admin#2026'], ['recepcion', 'Demo#2026'], ['dra.quispe', 'Demo#2026'], ['dr.torres', 'Demo#2026']]) {
    const r = await api('/auth/login', { method: 'POST', body: { usuario: u, password: p } });
    assert.equal(r.status, 200, u); tokens[u] = r.body.token;
  }
});

let pacienteId, citaId, atencionId;
test('RF1: registrar y consultar paciente', async () => {
  const nuevo = { dni: '71234567', nombres: 'Elena', apellidos: 'Vargas Cruz', fecha_nacimiento: '1995-06-01', sexo: 'F', telefono: '999111222', seguro: 'SIS' };
  const r = await api('/pacientes', { method: 'POST', token: tokens.recepcion, body: nuevo });
  assert.equal(r.status, 201); pacienteId = r.body.id;
  const dup = await api('/pacientes', { method: 'POST', token: tokens.recepcion, body: nuevo });
  assert.equal(dup.status, 409, 'DNI duplicado');
  const mal = await api('/pacientes', { method: 'POST', token: tokens.recepcion, body: { ...nuevo, dni: '12' } });
  assert.equal(mal.status, 400, 'validación de DNI');
  const b = await api('/pacientes?q=Vargas', { token: tokens['dra.quispe'] });
  assert.ok(b.body.some(p => p.id === pacienteId));
});

test('seguridad: un médico no puede registrar pacientes (403)', async () => {
  const r = await api('/pacientes', { method: 'POST', token: tokens['dra.quispe'], body: {} });
  assert.equal(r.status, 403);
});

test('RF2: registrar y administrar cita (sin cruces de horario)', async () => {
  const medicos = (await api('/medicos', { token: tokens.recepcion })).body;
  const quispe = medicos.find(m => m.apellidos.startsWith('Quispe'));
  const cita = { paciente_id: pacienteId, medico_id: quispe.id, fecha_hora: '2030-01-15T09:00', motivo: 'Dolor de cabeza' };
  const r = await api('/citas', { method: 'POST', token: tokens.recepcion, body: cita });
  assert.equal(r.status, 201); citaId = r.body.id;
  assert.equal((await api('/citas', { method: 'POST', token: tokens.recepcion, body: cita })).status, 409);
  const rep = await api('/citas/' + citaId, { method: 'PATCH', token: tokens.recepcion, body: { fecha_hora: '2030-01-15T10:00' } });
  assert.equal(rep.status, 200);
  const agenda = await api('/citas?fecha=2030-01-15', { token: tokens['dra.quispe'] });
  assert.ok(agenda.body.some(c => c.id === citaId), 'la médica ve la cita en su agenda');
  const otra = await api('/citas?fecha=2030-01-15', { token: tokens['dr.torres'] });
  assert.ok(!otra.body.some(c => c.id === citaId), 'otro médico no ve la cita');
});

test('RF3: registrar atención con observaciones y cerrar la cita', async () => {
  const r = await api('/atenciones', { method: 'POST', token: tokens['dra.quispe'], body: {
    paciente_id: pacienteId, cita_id: citaId, fecha: '2030-01-15T10:05', motivo: 'Dolor de cabeza',
    diagnostico: 'Prueba: cefalea tensional', observaciones: 'Observación de prueba', presion: '118/76', temperatura: 36.8, peso_kg: 58 } });
  assert.equal(r.status, 201); atencionId = r.body.id;
  const recep = await api('/atenciones', { method: 'POST', token: tokens.recepcion, body: {} });
  assert.equal(recep.status, 403, 'recepción no registra atenciones');
});

test('RF6: subir y descargar adjunto (almacenamiento)', async () => {
  const fd = new FormData();
  fd.append('archivo', new Blob(['%PDF-1.4 resultado de prueba'], { type: 'application/pdf' }), 'resultado.pdf');
  const r = await api(`/atenciones/${atencionId}/adjuntos`, { method: 'POST', token: tokens['dra.quispe'], body: fd });
  assert.equal(r.status, 201);
  const d = await api('/adjuntos/' + r.body.id, { token: tokens['dra.quispe'] });
  assert.equal(d.status, 200); assert.match(d.body, /resultado de prueba/);
});

test('RF4: historial del paciente', async () => {
  const r = await api(`/pacientes/${pacienteId}/historial`, { token: tokens['dra.quispe'] });
  assert.equal(r.status, 200);
  assert.equal(r.body.atenciones.length, 1);
  assert.equal(r.body.atenciones[0].adjuntos.length, 1);
  assert.equal(r.body.citas[0].estado, 'ATENDIDA');
});

test('RF5: gestionar médicos y especialidades (solo ADMIN)', async () => {
  const e = await api('/especialidades', { method: 'POST', token: tokens.admin, body: { nombre: 'Psicología', descripcion: 'Salud mental' } });
  assert.equal(e.status, 201);
  const m = await api('/medicos', { method: 'POST', token: tokens.admin, body: { dni: '43445566', nombres: 'Iván', apellidos: 'Salas Paz', cmp: 'CPsP999', especialidad_id: e.body.id } });
  assert.equal(m.status, 201);
  assert.equal((await api('/especialidades', { method: 'POST', token: tokens.recepcion, body: { nombre: 'X' } })).status, 403);
});

test('auditoría registra las acciones', async () => {
  const r = await api('/admin/auditoria', { token: tokens.admin });
  assert.equal(r.status, 200);
  const acciones = new Set(r.body.map(x => x.accion));
  for (const a of ['LOGIN', 'LOGIN_FALLIDO', 'CREAR', 'SUBIR_ADJUNTO', 'VER_HISTORIAL']) assert.ok(acciones.has(a), a);
  assert.equal((await api('/admin/auditoria', { token: tokens.recepcion })).status, 403);
});
