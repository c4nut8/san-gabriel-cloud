// Interfaz web del Centro de Salud San Gabriel (JavaScript sin frameworks)
'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fh = v => v ? String(v).slice(0, 16).replace('T', ' ') : '';
const fd = v => v ? String(v).slice(0, 10) : '';
const hoy = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const edad = f => { if (!f) return ''; const n = new Date(fd(f)), h = new Date(); let e = h.getFullYear() - n.getFullYear(); if (h < new Date(h.getFullYear(), n.getMonth(), n.getDate())) e--; return e; };

let sesion = JSON.parse(sessionStorage.getItem('sg_sesion') || 'null');
let cache = { medicos: [], especialidades: [] };
let ultimasCitas = [];

async function api(ruta, opciones = {}) {
  const o = { ...opciones, headers: { ...(opciones.headers || {}) } };
  if (sesion) o.headers.Authorization = `Bearer ${sesion.token}`;
  if (o.body && !(o.body instanceof FormData)) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(o.body); }
  const r = await fetch('/api' + ruta, o);
  if (r.status === 401 && ruta !== '/auth/login') { salir(); throw new Error('Sesión expirada'); }
  if (o.crudo) { if (!r.ok) throw new Error('No se pudo descargar'); return r; }
  const datos = r.status === 204 ? null : await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(datos.error || `Error ${r.status}`);
  return datos;
}

function aviso(msg, mal = false) {
  const a = $('#aviso'); a.textContent = msg; a.className = 'aviso ver' + (mal ? ' mal' : '');
  clearTimeout(a._t); a._t = setTimeout(() => a.className = 'aviso', 3200);
}
const datosForm = f => Object.fromEntries(new FormData(f).entries());
const puede = (...roles) => roles.includes(sesion?.usuario.rol);

function modal(html, alMontar) {
  $('#modal-cuerpo').innerHTML = html; $('#modal').showModal();
  $('#modal-cuerpo').querySelectorAll('[data-cerrar]').forEach(b => b.addEventListener('click', () => $('#modal').close()));
  alMontar && alMontar($('#modal-cuerpo'));
}

// ---------- Sesión ----------
$('#form-login').addEventListener('submit', async e => {
  e.preventDefault(); $('#login-error').textContent = '';
  try {
    sesion = await api('/auth/login', { method: 'POST', body: datosForm(e.target) });
    sessionStorage.setItem('sg_sesion', JSON.stringify(sesion)); entrar();
  } catch (err) { $('#login-error').textContent = err.message; }
});
function salir() { sesion = null; sessionStorage.removeItem('sg_sesion'); $('#vista-app').classList.add('oculto'); $('#vista-login').classList.remove('oculto'); }
$('#btn-salir').addEventListener('click', salir);

async function entrar() {
  $('#vista-login').classList.add('oculto'); $('#vista-app').classList.remove('oculto');
  $('#usuario-nombre').textContent = sesion.usuario.nombre;
  $('#usuario-rol').textContent = { ADMIN: 'Administrador', RECEPCION: 'Recepción / Admisión', MEDICO: 'Médico' }[sesion.usuario.rol];
  document.querySelectorAll('#menu [data-rol]').forEach(a => a.classList.toggle('oculto', !puede(a.dataset.rol)));
  await cargarCatalogo(); ir('inicio');
}
async function cargarCatalogo() {
  [cache.medicos, cache.especialidades] = await Promise.all([api('/medicos'), api('/especialidades')]);
}
$('#menu').addEventListener('click', e => { const v = e.target.dataset.vista; if (v) ir(v); });

const vistas = {};
function ir(v) {
  document.querySelectorAll('#menu a').forEach(a => a.classList.toggle('activo', a.dataset.vista === v));
  vistas[v]().catch(err => aviso(err.message, true));
}

// ---------- Inicio ----------
vistas.inicio = async () => {
  const [r, citas] = await Promise.all([api('/resumen'), api(`/citas?fecha=${hoy()}`)]);
  $('#contenido').innerHTML = `
    <div class="cabecera"><h1>Hola, ${esc(sesion.usuario.nombre)}</h1><span class="etiqueta">Instancia: ${esc(r.instancia)}</span></div>
    <div class="cifras">
      ${[['pacientes', 'Pacientes'], ['medicos', 'Médicos'], ['citas', 'Citas'], ['atenciones', 'Atenciones'], ['adjuntos', 'Archivos en la nube']]
        .map(([k, t]) => `<div class="tarjeta cifra"><b>${r[k]}</b><span>${t}</span></div>`).join('')}
    </div>
    <h2>${sesion.usuario.rol === 'MEDICO' ? 'Mi agenda de hoy' : 'Citas de hoy'} (${hoy()})</h2>
    ${tablaCitas(citas)}`;
  enlazarCitas();
};

// ---------- Pacientes ----------
vistas.pacientes = async (q = '') => {
  const lista = await api('/pacientes?q=' + encodeURIComponent(q));
  $('#contenido').innerHTML = `
    <div class="cabecera"><h1>Pacientes</h1>${puede('ADMIN', 'RECEPCION') ? '<button class="btn primario" id="nuevo-pac">Registrar paciente</button>' : ''}</div>
    <form id="buscar" class="fila" style="margin-bottom:14px"><input name="q" placeholder="Buscar por DNI, nombres o apellidos" value="${esc(q)}"><button class="btn" style="flex:0">Buscar</button></form>
    <div class="tabla"><table><thead><tr><th>DNI</th><th>Paciente</th><th>Edad</th><th>Sexo</th><th>Teléfono</th><th>Seguro</th><th></th></tr></thead><tbody>
    ${lista.map(p => `<tr><td>${esc(p.dni)}</td><td>${esc(p.apellidos)}, ${esc(p.nombres)}</td><td>${edad(p.fecha_nacimiento)}</td>
      <td>${esc(p.sexo)}</td><td>${esc(p.telefono)}</td><td>${esc(p.seguro)}</td>
      <td style="white-space:nowrap"><button class="btn chico" data-hist="${p.id}">Historial</button>
      ${puede('ADMIN', 'RECEPCION') ? `<button class="btn chico" data-edit="${p.id}">Editar</button>` : ''}</td></tr>`).join('')
      || '<tr><td colspan="7" class="vacio">Sin resultados</td></tr>'}
    </tbody></table></div>`;
  $('#buscar').addEventListener('submit', e => { e.preventDefault(); vistas.pacientes(e.target.q.value).catch(er => aviso(er.message, true)); });
  $('#nuevo-pac')?.addEventListener('click', () => formPaciente());
  $('#contenido').querySelectorAll('[data-hist]').forEach(b => b.addEventListener('click', () => verHistorial(b.dataset.hist)));
  $('#contenido').querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', async () => formPaciente(await api('/pacientes/' + b.dataset.edit))));
};

function formPaciente(p = {}) {
  modal(`<h2>${p.id ? 'Editar' : 'Registrar'} paciente</h2>
    <form id="f-pac" class="rejilla">
      <label>DNI<input name="dni" maxlength="8" pattern="\\d{8}" required value="${esc(p.dni)}"></label>
      <label>Fecha de nacimiento<input name="fecha_nacimiento" type="date" required value="${fd(p.fecha_nacimiento)}"></label>
      <label>Nombres<input name="nombres" required value="${esc(p.nombres)}"></label>
      <label>Apellidos<input name="apellidos" required value="${esc(p.apellidos)}"></label>
      <label>Sexo<select name="sexo"><option value="F">Femenino</option><option value="M" ${p.sexo === 'M' ? 'selected' : ''}>Masculino</option></select></label>
      <label>Teléfono<input name="telefono" value="${esc(p.telefono)}"></label>
      <label class="ancho">Dirección<input name="direccion" value="${esc(p.direccion)}"></label>
      <label>Seguro<select name="seguro">${['SIS', 'EsSalud', 'Particular', 'Otro'].map(s => `<option ${p.seguro === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      <div class="acciones ancho"><button type="button" class="btn" data-cerrar>Cancelar</button><button class="btn primario">Guardar</button></div>
    </form>`, c => c.querySelector('#f-pac').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await api('/pacientes' + (p.id ? '/' + p.id : ''), { method: p.id ? 'PUT' : 'POST', body: datosForm(e.target) });
      $('#modal').close(); aviso('Paciente guardado'); vistas.pacientes();
    } catch (err) { aviso(err.message, true); }
  }));
}

async function verHistorial(id) {
  const h = await api(`/pacientes/${id}/historial`); const p = h.paciente;
  modal(`<div class="cabecera"><div><h2 style="margin:0">${esc(p.apellidos)}, ${esc(p.nombres)}</h2>
      <small>DNI ${esc(p.dni)} · ${edad(p.fecha_nacimiento)} años · ${esc(p.seguro || '')}</small></div>
      ${puede('ADMIN', 'MEDICO') ? '<button class="btn primario" id="nueva-at">Registrar atención</button>' : ''}</div>
    <h2>Historial de atenciones (${h.atenciones.length})</h2>
    ${h.atenciones.map(a => `<div class="atencion"><b>${esc(a.motivo)}</b> <small>· ${fh(a.fecha)} · ${esc(a.especialidad)} · Dr(a). ${esc(a.medico_apellidos)}</small>
      <div class="vitales">${a.presion ? `PA ${esc(a.presion)}` : ''} ${a.temperatura ? `· T ${esc(a.temperatura)} °C` : ''} ${a.peso_kg ? `· Peso ${esc(a.peso_kg)} kg` : ''} ${a.talla_cm ? `· Talla ${esc(a.talla_cm)} cm` : ''}</div>
      ${a.diagnostico ? `<div><b>Dx:</b> ${esc(a.diagnostico)}</div>` : ''}
      ${a.observaciones ? `<div><b>Observaciones:</b> ${esc(a.observaciones)}</div>` : ''}
      ${a.tratamiento ? `<div><b>Indicaciones:</b> ${esc(a.tratamiento)}</div>` : ''}
      <div style="margin-top:6px">${a.adjuntos.map(j => `<button class="btn chico" data-adj="${j.id}">📎 ${esc(j.nombre_original)}</button>`).join(' ')}
      ${puede('ADMIN', 'MEDICO') ? `<label class="btn chico" style="display:inline-block">Subir archivo<input type="file" accept=".pdf,.jpg,.jpeg,.png" data-subir="${a.id}" hidden></label>` : ''}</div>
    </div>`).join('') || '<p class="vacio">Sin atenciones registradas</p>'}
    <h2 style="margin-top:16px">Citas</h2>
    <div class="tabla"><table><tbody>${h.citas.map(c => `<tr><td>${fh(c.fecha_hora)}</td><td>${esc(c.motivo)}</td><td>Dr(a). ${esc(c.medico_apellidos)}</td><td><span class="etiqueta ${c.estado}">${c.estado}</span></td></tr>`).join('') || '<tr><td class="vacio">Sin citas</td></tr>'}</tbody></table></div>
    <div class="acciones"><button class="btn" data-cerrar>Cerrar</button></div>`, c => {
    c.querySelector('#nueva-at')?.addEventListener('click', () => formAtencion(p));
    c.querySelectorAll('[data-adj]').forEach(b => b.addEventListener('click', () => abrirAdjunto(b.dataset.adj)));
    c.querySelectorAll('[data-subir]').forEach(inp => inp.addEventListener('change', async () => {
      const fdata = new FormData(); fdata.append('archivo', inp.files[0]);
      try { await api(`/atenciones/${inp.dataset.subir}/adjuntos`, { method: 'POST', body: fdata }); aviso('Archivo subido a la nube'); verHistorial(id); }
      catch (err) { aviso(err.message, true); }
    }));
  });
}

async function abrirAdjunto(id) {
  try { const r = await api('/adjuntos/' + id, { crudo: true }); window.open(URL.createObjectURL(await r.blob()), '_blank'); }
  catch (err) { aviso(err.message, true); }
}

function formAtencion(p, cita) {
  const ahora = new Date(); ahora.setMinutes(ahora.getMinutes() - ahora.getTimezoneOffset());
  modal(`<h2>Registrar atención — ${esc(p.apellidos)}, ${esc(p.nombres)}</h2>
    <form id="f-at" class="rejilla">
      <label>Fecha y hora<input name="fecha" type="datetime-local" required value="${ahora.toISOString().slice(0, 16)}"></label>
      ${sesion.usuario.rol === 'ADMIN' ? `<label>Médico<select name="medico_id">${cache.medicos.map(m => `<option value="${m.id}" ${cita?.medico_id === m.id ? 'selected' : ''}>${esc(m.apellidos)} (${esc(m.especialidad)})</option>`).join('')}</select></label>` : '<span></span>'}
      <label class="ancho">Motivo de consulta<input name="motivo" required value="${esc(cita?.motivo || '')}"></label>
      <label>Presión arterial<input name="presion" placeholder="120/80"></label>
      <label>Temperatura (°C)<input name="temperatura" type="number" step="0.1"></label>
      <label>Peso (kg)<input name="peso_kg" type="number" step="0.1"></label>
      <label>Talla (cm)<input name="talla_cm" type="number" step="0.1"></label>
      <label class="ancho">Diagnóstico (prueba)<input name="diagnostico"></label>
      <label class="ancho">Observaciones médicas (prueba)<textarea name="observaciones" rows="3"></textarea></label>
      <label class="ancho">Tratamiento / indicaciones<textarea name="tratamiento" rows="2"></textarea></label>
      <div class="acciones ancho"><button type="button" class="btn" data-cerrar>Cancelar</button><button class="btn primario">Guardar atención</button></div>
    </form>`, c => c.querySelector('#f-at').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await api('/atenciones', { method: 'POST', body: { ...datosForm(e.target), paciente_id: p.id, cita_id: cita?.id || null } });
      aviso('Atención registrada'); verHistorial(p.id);
    } catch (err) { aviso(err.message, true); }
  }));
}

// ---------- Citas ----------
function tablaCitas(citas) {
  ultimasCitas = citas;
  return `<div class="tabla"><table><thead><tr><th>Hora</th><th>Paciente</th><th>Médico</th><th>Motivo</th><th>Estado</th><th></th></tr></thead><tbody>
  ${citas.map(c => `<tr><td>${fh(c.fecha_hora)}</td><td>${esc(c.paciente_apellidos)}, ${esc(c.paciente_nombres)}<br><small>DNI ${esc(c.dni)}</small></td>
    <td>Dr(a). ${esc(c.medico_apellidos)}<br><small>${esc(c.especialidad)}</small></td><td>${esc(c.motivo)}</td>
    <td><span class="etiqueta ${c.estado}">${c.estado.replace('_', ' ')}</span></td>
    <td style="white-space:nowrap">${c.estado === 'PROGRAMADA' ? `
      ${puede('ADMIN', 'MEDICO') ? `<button class="btn chico primario" data-atender="${c.id}">Atender</button>` : ''}
      <button class="btn chico" data-estado="NO_ASISTIO" data-cita="${c.id}">No asistió</button>
      ${puede('ADMIN', 'RECEPCION') ? `<button class="btn chico" data-estado="CANCELADA" data-cita="${c.id}">Cancelar</button>` : ''}` : ''}</td></tr>`).join('')
    || '<tr><td colspan="6" class="vacio">No hay citas</td></tr>'}</tbody></table></div>`;
}
function enlazarCitas() {
  $('#contenido').querySelectorAll('[data-estado]').forEach(b => b.addEventListener('click', async () => {
    try { await api('/citas/' + b.dataset.cita, { method: 'PATCH', body: { estado: b.dataset.estado } }); aviso('Cita actualizada'); ir(document.querySelector('#menu a.activo').dataset.vista); }
    catch (err) { aviso(err.message, true); }
  }));
  $('#contenido').querySelectorAll('[data-atender]').forEach(b => b.addEventListener('click', async () => {
    const c = ultimasCitas.find(x => x.id === Number(b.dataset.atender));
    formAtencion(await api('/pacientes/' + c.paciente_id), c);
  }));
}

vistas.citas = async (fecha = hoy(), medico = '') => {
  const citas = await api(`/citas?fecha=${fecha}${medico ? '&medico_id=' + medico : ''}`);
  $('#contenido').innerHTML = `
    <div class="cabecera"><h1>Citas médicas</h1>${puede('ADMIN', 'RECEPCION') ? '<button class="btn primario" id="nueva-cita">Nueva cita</button>' : ''}</div>
    <form id="filtro" class="fila" style="margin-bottom:14px">
      <label>Fecha<input type="date" name="fecha" value="${fecha}"></label>
      ${sesion.usuario.rol !== 'MEDICO' ? `<label>Médico<select name="medico"><option value="">Todos</option>${cache.medicos.map(m => `<option value="${m.id}" ${String(m.id) === String(medico) ? 'selected' : ''}>${esc(m.apellidos)} — ${esc(m.especialidad)}</option>`).join('')}</select></label>` : ''}
      <button class="btn" style="flex:0">Ver</button></form>
    ${tablaCitas(citas)}`;
  $('#filtro').addEventListener('submit', e => { e.preventDefault(); vistas.citas(e.target.fecha.value, e.target.medico?.value || '').catch(er => aviso(er.message, true)); });
  $('#nueva-cita')?.addEventListener('click', formCita);
  enlazarCitas();
};

function formCita() {
  modal(`<h2>Nueva cita</h2>
    <form id="f-cita" class="rejilla">
      <label class="ancho">Paciente (DNI o apellido)<input id="buscar-pac" placeholder="Escriba y presione Buscar"></label>
      <div class="ancho fila"><select name="paciente_id" id="sel-pac" required><option value="">— busque un paciente —</option></select><button type="button" class="btn" id="btn-bp" style="flex:0">Buscar</button></div>
      <label>Médico<select name="medico_id" required>${cache.medicos.filter(m => m.activo).map(m => `<option value="${m.id}">${esc(m.apellidos)}, ${esc(m.nombres)} — ${esc(m.especialidad)}</option>`).join('')}</select></label>
      <label>Fecha y hora<input type="datetime-local" name="fecha_hora" required step="900"></label>
      <label class="ancho">Motivo<input name="motivo"></label>
      <div class="acciones ancho"><button type="button" class="btn" data-cerrar>Cancelar</button><button class="btn primario">Registrar cita</button></div>
    </form>`, c => {
    c.querySelector('#btn-bp').addEventListener('click', async () => {
      const l = await api('/pacientes?q=' + encodeURIComponent(c.querySelector('#buscar-pac').value));
      c.querySelector('#sel-pac').innerHTML = l.map(p => `<option value="${p.id}">${esc(p.dni)} — ${esc(p.apellidos)}, ${esc(p.nombres)}</option>`).join('') || '<option value="">Sin resultados</option>';
    });
    c.querySelector('#f-cita').addEventListener('submit', async e => {
      e.preventDefault();
      try { const d = datosForm(e.target); await api('/citas', { method: 'POST', body: d }); $('#modal').close(); aviso('Cita registrada'); vistas.citas(d.fecha_hora.slice(0, 10)); }
      catch (err) { aviso(err.message, true); }
    });
  });
}

// ---------- Médicos y especialidades ----------
vistas.medicos = async () => {
  await cargarCatalogo();
  const adm = puede('ADMIN');
  $('#contenido').innerHTML = `
    <div class="cabecera"><h1>Médicos y especialidades</h1>${adm ? '<div><button class="btn" id="nueva-esp">Nueva especialidad</button> <button class="btn primario" id="nuevo-med">Nuevo médico</button></div>' : ''}</div>
    <div class="tabla"><table><thead><tr><th>Médico</th><th>DNI</th><th>CMP/COP</th><th>Especialidad</th><th>Contacto</th><th>Estado</th>${adm ? '<th></th>' : ''}</tr></thead><tbody>
    ${cache.medicos.map(m => `<tr><td>${esc(m.apellidos)}, ${esc(m.nombres)}</td><td>${esc(m.dni)}</td><td>${esc(m.cmp)}</td><td>${esc(m.especialidad)}</td>
      <td>${esc(m.telefono)}<br><small>${esc(m.email)}</small></td><td>${m.activo ? 'Activo' : 'Inactivo'}</td>
      ${adm ? `<td><button class="btn chico" data-med="${m.id}">Editar</button></td>` : ''}</tr>`).join('')}
    </tbody></table></div>
    <h2 style="margin-top:20px">Especialidades</h2>
    <div class="tabla"><table><tbody>${cache.especialidades.map(e => `<tr><td><b>${esc(e.nombre)}</b></td><td>${esc(e.descripcion)}</td></tr>`).join('')}</tbody></table></div>`;
  $('#nuevo-med')?.addEventListener('click', () => formMedico());
  $('#nueva-esp')?.addEventListener('click', formEspecialidad);
  $('#contenido').querySelectorAll('[data-med]').forEach(b => b.addEventListener('click', () => formMedico(cache.medicos.find(m => m.id === Number(b.dataset.med)))));
};

function formMedico(m = {}) {
  modal(`<h2>${m.id ? 'Editar' : 'Nuevo'} médico</h2>
    <form id="f-med" class="rejilla">
      <label>Nombres<input name="nombres" required value="${esc(m.nombres)}"></label>
      <label>Apellidos<input name="apellidos" required value="${esc(m.apellidos)}"></label>
      <label>DNI<input name="dni" maxlength="8" required value="${esc(m.dni)}"></label>
      <label>CMP / COP<input name="cmp" required value="${esc(m.cmp)}"></label>
      <label>Especialidad<select name="especialidad_id">${cache.especialidades.map(e => `<option value="${e.id}" ${m.especialidad_id === e.id ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select></label>
      <label>Teléfono<input name="telefono" value="${esc(m.telefono)}"></label>
      <label>Correo<input name="email" type="email" value="${esc(m.email)}"></label>
      ${m.id ? `<label>Estado<select name="activo"><option value="1">Activo</option><option value="0" ${m.activo ? '' : 'selected'}>Inactivo</option></select></label>` : ''}
      <div class="acciones ancho"><button type="button" class="btn" data-cerrar>Cancelar</button><button class="btn primario">Guardar</button></div>
    </form>`, c => c.querySelector('#f-med').addEventListener('submit', async e => {
    e.preventDefault(); const d = datosForm(e.target); if (m.id) d.activo = d.activo === '1';
    try { await api('/medicos' + (m.id ? '/' + m.id : ''), { method: m.id ? 'PUT' : 'POST', body: d }); $('#modal').close(); aviso('Médico guardado'); vistas.medicos(); }
    catch (err) { aviso(err.message, true); }
  }));
}
function formEspecialidad() {
  modal(`<h2>Nueva especialidad</h2><form id="f-esp" class="rejilla">
      <label class="ancho">Nombre<input name="nombre" required></label><label class="ancho">Descripción<input name="descripcion"></label>
      <div class="acciones ancho"><button type="button" class="btn" data-cerrar>Cancelar</button><button class="btn primario">Guardar</button></div></form>`,
  c => c.querySelector('#f-esp').addEventListener('submit', async e => {
    e.preventDefault();
    try { await api('/especialidades', { method: 'POST', body: datosForm(e.target) }); $('#modal').close(); aviso('Especialidad creada'); vistas.medicos(); }
    catch (err) { aviso(err.message, true); }
  }));
}

// ---------- Administración ----------
vistas.admin = async () => {
  const [usuarios, log] = await Promise.all([api('/admin/usuarios'), api('/admin/auditoria')]);
  $('#contenido').innerHTML = `
    <div class="cabecera"><h1>Usuarios y auditoría</h1><button class="btn primario" id="nuevo-usr">Nuevo usuario</button></div>
    <div class="tabla"><table><thead><tr><th>Usuario</th><th>Nombre</th><th>Rol</th><th>Estado</th><th></th></tr></thead><tbody>
    ${usuarios.map(u => `<tr><td>${esc(u.usuario)}</td><td>${esc(u.nombre)}</td><td>${esc(u.rol)}</td><td>${u.activo ? 'Activo' : 'Inactivo'}</td>
      <td><button class="btn chico" data-usr="${u.id}" data-act="${u.activo ? 0 : 1}">${u.activo ? 'Desactivar' : 'Activar'}</button></td></tr>`).join('')}
    </tbody></table></div>
    <h2 style="margin-top:20px">Bitácora de auditoría (últimos 100 eventos)</h2>
    <div class="tabla"><table><thead><tr><th>Fecha (UTC)</th><th>Usuario</th><th>Acción</th><th>Entidad</th><th>IP</th></tr></thead><tbody>
    ${log.map(l => `<tr><td>${fh(l.fecha)}</td><td>${esc(l.usuario)}</td><td>${esc(l.accion)}</td><td>${esc(l.entidad || '')} ${l.entidad_id ? '#' + l.entidad_id : ''}</td><td>${esc(l.ip)}</td></tr>`).join('')}
    </tbody></table></div>`;
  $('#contenido').querySelectorAll('[data-usr]').forEach(b => b.addEventListener('click', async () => {
    try { await api('/admin/usuarios/' + b.dataset.usr, { method: 'PATCH', body: { activo: b.dataset.act === '1' } }); vistas.admin(); }
    catch (err) { aviso(err.message, true); }
  }));
  $('#nuevo-usr').addEventListener('click', () => modal(`<h2>Nuevo usuario</h2><form id="f-usr" class="rejilla">
      <label>Usuario<input name="usuario" required placeholder="ej. dr.perez"></label><label>Nombre completo<input name="nombre" required></label>
      <label>Contraseña<input name="password" type="password" required minlength="8"></label>
      <label>Rol<select name="rol"><option>RECEPCION</option><option>MEDICO</option><option>ADMIN</option></select></label>
      <label class="ancho">Médico vinculado (solo rol MÉDICO)<select name="medico_id"><option value="">—</option>${cache.medicos.map(m => `<option value="${m.id}">${esc(m.apellidos)}, ${esc(m.nombres)}</option>`).join('')}</select></label>
      <div class="acciones ancho"><button type="button" class="btn" data-cerrar>Cancelar</button><button class="btn primario">Crear</button></div></form>`,
  c => c.querySelector('#f-usr').addEventListener('submit', async e => {
    e.preventDefault();
    try { await api('/admin/usuarios', { method: 'POST', body: datosForm(e.target) }); $('#modal').close(); aviso('Usuario creado'); vistas.admin(); }
    catch (err) { aviso(err.message, true); }
  })));
};

if (sesion) entrar().catch(salir);
