-- Esquema para Azure SQL Database (idempotente: se ejecuta en cada arranque)
IF OBJECT_ID('dbo.especialidades') IS NULL
BEGIN
  CREATE TABLE dbo.especialidades (
    id INT IDENTITY PRIMARY KEY,
    nombre NVARCHAR(80) NOT NULL UNIQUE,
    descripcion NVARCHAR(250) NULL
  );
END
GO
IF OBJECT_ID('dbo.medicos') IS NULL
BEGIN
  CREATE TABLE dbo.medicos (
    id INT IDENTITY PRIMARY KEY,
    dni CHAR(8) NOT NULL UNIQUE,
    nombres NVARCHAR(80) NOT NULL,
    apellidos NVARCHAR(80) NOT NULL,
    cmp NVARCHAR(10) NOT NULL UNIQUE,
    especialidad_id INT NOT NULL REFERENCES dbo.especialidades(id),
    telefono NVARCHAR(15) NULL,
    email NVARCHAR(120) NULL,
    activo BIT NOT NULL DEFAULT 1
  );
END
GO
IF OBJECT_ID('dbo.pacientes') IS NULL
BEGIN
  CREATE TABLE dbo.pacientes (
    id INT IDENTITY PRIMARY KEY,
    dni CHAR(8) NOT NULL UNIQUE,
    nombres NVARCHAR(80) NOT NULL,
    apellidos NVARCHAR(80) NOT NULL,
    fecha_nacimiento DATE NOT NULL,
    sexo CHAR(1) NOT NULL CHECK (sexo IN ('F','M')),
    telefono NVARCHAR(15) NULL,
    direccion NVARCHAR(200) NULL,
    seguro NVARCHAR(30) NULL,
    creado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
  );
  CREATE INDEX IX_pacientes_apellidos ON dbo.pacientes(apellidos, nombres);
END
GO
IF OBJECT_ID('dbo.citas') IS NULL
BEGIN
  CREATE TABLE dbo.citas (
    id INT IDENTITY PRIMARY KEY,
    paciente_id INT NOT NULL REFERENCES dbo.pacientes(id),
    medico_id INT NOT NULL REFERENCES dbo.medicos(id),
    fecha_hora DATETIME2(0) NOT NULL,
    motivo NVARCHAR(250) NULL,
    estado NVARCHAR(12) NOT NULL DEFAULT 'PROGRAMADA'
      CHECK (estado IN ('PROGRAMADA','ATENDIDA','CANCELADA','NO_ASISTIO')),
    creado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
  );
  CREATE INDEX IX_citas_medico_fecha ON dbo.citas(medico_id, fecha_hora);
  CREATE INDEX IX_citas_paciente ON dbo.citas(paciente_id);
END
GO
IF OBJECT_ID('dbo.atenciones') IS NULL
BEGIN
  CREATE TABLE dbo.atenciones (
    id INT IDENTITY PRIMARY KEY,
    paciente_id INT NOT NULL REFERENCES dbo.pacientes(id),
    medico_id INT NOT NULL REFERENCES dbo.medicos(id),
    cita_id INT NULL REFERENCES dbo.citas(id),
    fecha DATETIME2(0) NOT NULL,
    motivo NVARCHAR(250) NOT NULL,
    diagnostico NVARCHAR(250) NULL,
    observaciones NVARCHAR(1000) NULL,
    tratamiento NVARCHAR(1000) NULL,
    peso_kg DECIMAL(5,2) NULL,
    talla_cm DECIMAL(5,1) NULL,
    presion NVARCHAR(10) NULL,
    temperatura DECIMAL(4,1) NULL,
    creado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
  );
  CREATE INDEX IX_atenciones_paciente_fecha ON dbo.atenciones(paciente_id, fecha DESC);
END
GO
IF OBJECT_ID('dbo.adjuntos') IS NULL
BEGIN
  CREATE TABLE dbo.adjuntos (
    id INT IDENTITY PRIMARY KEY,
    atencion_id INT NOT NULL REFERENCES dbo.atenciones(id),
    nombre_original NVARCHAR(200) NOT NULL,
    blob_nombre NVARCHAR(300) NOT NULL,
    content_type NVARCHAR(100) NOT NULL,
    tamano INT NOT NULL,
    subido_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
  );
END
GO
IF OBJECT_ID('dbo.usuarios') IS NULL
BEGIN
  CREATE TABLE dbo.usuarios (
    id INT IDENTITY PRIMARY KEY,
    usuario NVARCHAR(40) NOT NULL UNIQUE,
    nombre NVARCHAR(120) NOT NULL,
    password_hash NVARCHAR(100) NOT NULL,
    rol NVARCHAR(12) NOT NULL CHECK (rol IN ('ADMIN','RECEPCION','MEDICO')),
    medico_id INT NULL REFERENCES dbo.medicos(id),
    activo BIT NOT NULL DEFAULT 1,
    creado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
  );
END
GO
IF OBJECT_ID('dbo.auditoria') IS NULL
BEGIN
  CREATE TABLE dbo.auditoria (
    id BIGINT IDENTITY PRIMARY KEY,
    usuario NVARCHAR(40) NULL,
    accion NVARCHAR(40) NOT NULL,
    entidad NVARCHAR(40) NULL,
    entidad_id INT NULL,
    detalle NVARCHAR(300) NULL,
    ip NVARCHAR(60) NULL,
    fecha DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
  );
END
GO
