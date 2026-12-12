// Datos iniciales: usuario administrador y, opcionalmente, datos de PRUEBA (ficticios).
const bcrypt = require('bcryptjs');
const config = require('../config');

async function sembrar(db) {
  const hayUsuarios = await db.get('SELECT COUNT(*) AS n FROM usuarios');
  if (Number(hayUsuarios.n) === 0) {
    await db.insert('usuarios', {
      usuario: 'admin', nombre: 'Administrador del sistema',
      password_hash: bcrypt.hashSync(config.adminPassword, 10), rol: 'ADMIN',
    });
    console.log('[seed] usuario admin creado');
  }
  if (!config.seedDemo) return;
  const hayEsp = await db.get('SELECT COUNT(*) AS n FROM especialidades');
  if (Number(hayEsp.n) > 0) return sembrarCitas(db);

  const esp = {};
  for (const [nombre, descripcion] of [
    ['Medicina General', 'Atención primaria y consulta externa'],
    ['Pediatría', 'Atención de niños y adolescentes'],
    ['Obstetricia', 'Control prenatal y salud materna'],
    ['Odontología', 'Salud bucal'],
  ]) esp[nombre] = await db.insert('especialidades', { nombre, descripcion });

  const medicos = [
    ['40112233', 'Rosa', 'Quispe Huamán', '051234', 'Medicina General'],
    ['41223344', 'Luis', 'Torres Rojas', '052345', 'Pediatría'],
    ['42334455', 'Carmen', 'Flores Díaz', 'COP3456', 'Obstetricia'],
  ];
  const medIds = [];
  for (const [dni, nombres, apellidos, cmp, e] of medicos)
    medIds.push(await db.insert('medicos', { dni, nombres, apellidos, cmp, especialidad_id: esp[e], activo: true }));

  const pass = bcrypt.hashSync('Demo#2026', 10);
  await db.insert('usuarios', { usuario: 'recepcion', nombre: 'Ana Recepción', password_hash: pass, rol: 'RECEPCION' });
  await db.insert('usuarios', { usuario: 'dra.quispe', nombre: 'Dra. Rosa Quispe', password_hash: pass, rol: 'MEDICO', medico_id: medIds[0] });
  await db.insert('usuarios', { usuario: 'dr.torres', nombre: 'Dr. Luis Torres', password_hash: pass, rol: 'MEDICO', medico_id: medIds[1] });

  const pacientes = [
    ['70000001', 'María', 'Pérez Gómez', '1990-04-12', 'F', '956000001', 'Jr. Lima 120, San Vicente de Cañete', 'SIS'],
    ['70000002', 'José', 'Ramírez Soto', '1985-09-30', 'M', '956000002', 'Av. Mariscal Benavides 455', 'EsSalud'],
    ['70000003', 'Lucía', 'Mendoza Ríos', '2019-02-05', 'F', '956000003', 'Calle Grau 78, Imperial', 'SIS'],
    ['70000004', 'Pedro', 'Chávez León', '1958-11-20', 'M', null, 'Mz B Lt 4, Nuevo Imperial', 'SIS'],
  ];
  const pacIds = [];
  for (const [dni, nombres, apellidos, fecha_nacimiento, sexo, telefono, direccion, seguro] of pacientes)
    pacIds.push(await db.insert('pacientes', { dni, nombres, apellidos, fecha_nacimiento, sexo, telefono, direccion, seguro }));

  await sembrarCitas(db);
  console.log('[seed] datos de prueba cargados');
}

// Citas y atención de prueba (se reintenta si una carga anterior quedó incompleta)
async function sembrarCitas(db) {
  const hay = await db.get('SELECT COUNT(*) AS n FROM citas');
  if (Number(hay.n) > 0) return;
  const pac = async dni => (await db.get('SELECT id FROM pacientes WHERE dni = @dni', { dni })).id;
  const med = async dni => (await db.get('SELECT id FROM medicos WHERE dni = @dni', { dni })).id;
  const pacIds = [await pac('70000001'), await pac('70000002'), await pac('70000003'), await pac('70000004')];
  const medIds = [await med('40112233'), await med('41223344'), await med('42334455')];
  const hoy = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10); // hora de Perú (UTC-5)
  const c1 = await db.insert('citas', { paciente_id: pacIds[0], medico_id: medIds[0], fecha_hora: `${hoy}T08:30`, motivo: 'Control de presión arterial', estado: 'ATENDIDA' });
  await db.insert('citas', { paciente_id: pacIds[2], medico_id: medIds[1], fecha_hora: `${hoy}T09:00`, motivo: 'Control de crecimiento', estado: 'PROGRAMADA' });
  await db.insert('citas', { paciente_id: pacIds[3], medico_id: medIds[0], fecha_hora: `${hoy}T10:00`, motivo: 'Dolor de rodilla', estado: 'PROGRAMADA' });
  await db.insert('atenciones', {
    paciente_id: pacIds[0], medico_id: medIds[0], cita_id: c1, fecha: `${hoy}T08:35`,
    motivo: 'Control de presión arterial', diagnostico: 'Prueba: hipertensión controlada',
    observaciones: 'Registro de PRUEBA con datos ficticios', tratamiento: 'Continuar indicaciones; control en 30 días',
    peso_kg: 64.5, talla_cm: 158, presion: '128/82', temperatura: 36.6,
  });
  console.log('[seed] citas de prueba cargadas');
}

module.exports = { sembrar };
