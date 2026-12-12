-- Esquema equivalente para SQLite (solo desarrollo y pruebas locales)
CREATE TABLE IF NOT EXISTS especialidades (
  id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL UNIQUE, descripcion TEXT);
CREATE TABLE IF NOT EXISTS medicos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, dni TEXT NOT NULL UNIQUE, nombres TEXT NOT NULL, apellidos TEXT NOT NULL,
  cmp TEXT NOT NULL UNIQUE, especialidad_id INTEGER NOT NULL REFERENCES especialidades(id),
  telefono TEXT, email TEXT, activo INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS pacientes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, dni TEXT NOT NULL UNIQUE, nombres TEXT NOT NULL, apellidos TEXT NOT NULL,
  fecha_nacimiento TEXT NOT NULL, sexo TEXT NOT NULL CHECK (sexo IN ('F','M')), telefono TEXT, direccion TEXT,
  seguro TEXT, creado_en TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS IX_pacientes_apellidos ON pacientes(apellidos, nombres);
CREATE TABLE IF NOT EXISTS citas (
  id INTEGER PRIMARY KEY AUTOINCREMENT, paciente_id INTEGER NOT NULL REFERENCES pacientes(id),
  medico_id INTEGER NOT NULL REFERENCES medicos(id), fecha_hora TEXT NOT NULL, motivo TEXT,
  estado TEXT NOT NULL DEFAULT 'PROGRAMADA' CHECK (estado IN ('PROGRAMADA','ATENDIDA','CANCELADA','NO_ASISTIO')),
  creado_en TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS IX_citas_medico_fecha ON citas(medico_id, fecha_hora);
CREATE INDEX IF NOT EXISTS IX_citas_paciente ON citas(paciente_id);
CREATE TABLE IF NOT EXISTS atenciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT, paciente_id INTEGER NOT NULL REFERENCES pacientes(id),
  medico_id INTEGER NOT NULL REFERENCES medicos(id), cita_id INTEGER REFERENCES citas(id), fecha TEXT NOT NULL,
  motivo TEXT NOT NULL, diagnostico TEXT, observaciones TEXT, tratamiento TEXT, peso_kg REAL, talla_cm REAL,
  presion TEXT, temperatura REAL, creado_en TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS IX_atenciones_paciente_fecha ON atenciones(paciente_id, fecha DESC);
CREATE TABLE IF NOT EXISTS adjuntos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, atencion_id INTEGER NOT NULL REFERENCES atenciones(id),
  nombre_original TEXT NOT NULL, blob_nombre TEXT NOT NULL, content_type TEXT NOT NULL, tamano INTEGER NOT NULL,
  subido_en TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT, usuario TEXT NOT NULL UNIQUE, nombre TEXT NOT NULL, password_hash TEXT NOT NULL,
  rol TEXT NOT NULL CHECK (rol IN ('ADMIN','RECEPCION','MEDICO')), medico_id INTEGER REFERENCES medicos(id),
  activo INTEGER NOT NULL DEFAULT 1, creado_en TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS auditoria (
  id INTEGER PRIMARY KEY AUTOINCREMENT, usuario TEXT, accion TEXT NOT NULL, entidad TEXT, entidad_id INTEGER,
  detalle TEXT, ip TEXT, fecha TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
