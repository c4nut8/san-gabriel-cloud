// Validación sencilla de entradas (evita datos inválidos y errores de BD).
class ErrorValidacion extends Error { constructor(m) { super(m); this.status = 400; } }

const reglas = {
  dni: v => /^\d{8}$/.test(v) || 'El DNI debe tener 8 dígitos',
  texto: (max) => v => (typeof v === 'string' && v.trim().length > 0 && v.length <= max) || `Texto requerido (máx. ${max})`,
  opcional: (max) => v => v == null || v === '' || (typeof v === 'string' && v.length <= max) || `Máximo ${max} caracteres`,
  fecha: v => (/^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v))) || 'Fecha inválida (AAAA-MM-DD)',
  fechaHora: v => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) && !isNaN(Date.parse(v))) || 'Fecha y hora inválidas (AAAA-MM-DDTHH:MM)',
  sexo: v => ['F', 'M'].includes(v) || 'Sexo debe ser F o M',
  entero: v => Number.isInteger(Number(v)) && Number(v) > 0 || 'Identificador inválido',
  numeroOpc: (min, max) => v => v == null || v === '' || (Number(v) >= min && Number(v) <= max) || `Valor fuera de rango (${min}-${max})`,
};

function validar(obj, esquema) {
  const limpio = {};
  for (const [campo, regla] of Object.entries(esquema)) {
    let v = obj[campo];
    if (typeof v === 'string') v = v.trim();
    const r = regla(v);
    if (r !== true) throw new ErrorValidacion(`${campo}: ${r}`);
    limpio[campo] = v === '' ? null : v;
  }
  return limpio;
}

module.exports = { validar, reglas, ErrorValidacion };
