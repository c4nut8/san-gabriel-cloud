# Centro de Salud San Gabriel — Solución Cloud en Microsoft Azure

Sistema web para registrar pacientes, citas, atenciones (con observaciones de prueba), historial clínico,
médicos y especialidades, con archivos adjuntos almacenados en la nube.

## Arquitectura (resumen)
| Capa | Servicio de Azure | Para qué |
|---|---|---|
| Aplicación (PaaS) | App Service Linux B1, Node.js 22 | API REST + interfaz web, HTTPS, health check |
| Datos | Azure SQL Database nivel Basic (5 DTU, 2 GB) | Pacientes, citas, atenciones, usuarios, auditoría |
| Archivos | Blob Storage (LRS, privado) | Resultados/imágenes adjuntas a las atenciones |
| Secretos | Key Vault (RBAC) | Contraseña SQL, secreto JWT, contraseña admin |
| Identidad | Identidad administrada de App Service | Acceso a Blob y Key Vault sin claves |
| Monitoreo | Application Insights + Log Analytics + alertas | Tiempos de respuesta, errores, disponibilidad |

## Estructura
```
app/                 Aplicación Node.js (Express)
  server.js          Punto de entrada
  src/db/            Acceso a datos (Azure SQL / SQLite local), esquema, datos de prueba
  src/routes/        API: auth, pacientes, citas, atenciones, adjuntos, catálogo, admin
  public/            Interfaz web (HTML/CSS/JS)
  test/              Pruebas funcionales automatizadas (node --test)
infra/main.bicep     Infraestructura como código
scripts/             Despliegue, actualización, recuperación, prueba de carga, eliminación
```

## Ejecutar en local (sin Azure)
```bash
cd app && npm install
npm test                 # 11 pruebas funcionales
npm run dev              # http://localhost:3000  (admin / Admin#2026)
```

## Desplegar en Azure (Cloud Shell, Bash)
```bash
bash scripts/desplegar.sh                # muestra las regiones permitidas
bash scripts/desplegar.sh chilecentral rg-sangabriel-cl <correo-opcional>
```
El script valida la plantilla, crea los recursos, publica el código y deja los accesos en `credenciales.txt`.

## Pruebas de continuidad y rendimiento
```bash
bash scripts/recuperacion.sh info          # estado de copias (PITR) e instancias
bash scripts/recuperacion.sh escalar       # 2 instancias (balanceo)
bash scripts/recuperacion.sh restaurar-bd  # restauración a un punto en el tiempo
node scripts/prueba-carga.js <url> recepcion 'Demo#2026' 20 30
```

## Roles
| Rol | Puede |
|---|---|
| ADMIN | Todo, incluidos médicos, especialidades, usuarios y auditoría |
| RECEPCION | Registrar/editar pacientes, registrar y reprogramar citas |
| MEDICO | Ver su agenda, registrar atenciones, subir adjuntos, ver historiales |

Al terminar la evaluación: `bash scripts/eliminar-todo.sh` para no consumir crédito.
Todos los datos clínicos del sistema son **ficticios y de prueba**.

## Despliegue realizado
- Región: Chile Central (única región de la suscripción Azure for Students con Azure SQL permitido; ahí no existe la oferta gratuita, por eso se usa SQL Basic).
- Grupo: rg-sangabriel-cl · URL: https://app-sangabriel-pzlx6vjccehke.azurewebsites.net
- Costo real: ≈ US$ 24.60/mes (B1 Linux 0.0238 US$/h + SQL Basic 0.2254 US$/día).
