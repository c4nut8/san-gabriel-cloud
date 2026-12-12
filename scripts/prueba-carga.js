// Prueba de rendimiento/carga simple (sin dependencias). Node 18+.
// Uso: node scripts/prueba-carga.js https://app-xxxx.azurewebsites.net <usuario> <contraseña> [concurrencia=20] [segundos=30]
const [,, URL_BASE, USUARIO = 'recepcion', PASS = 'Demo#2026', CONC = '20', SEG = '30'] = process.argv;
if (!URL_BASE) { console.error('Indique la URL de la app'); process.exit(1); }

const rutas = ['/api/pacientes?q=a', '/api/citas', '/api/medicos', '/api/resumen'];
const tiempos = []; let errores = 0; const instancias = {};

(async () => {
  const r = await fetch(URL_BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usuario: USUARIO, password: PASS }) });
  if (!r.ok) { console.error('Login falló:', r.status, await r.text()); process.exit(1); }
  const { token } = await r.json();
  const fin = Date.now() + Number(SEG) * 1000;
  console.log(`Carga: ${CONC} usuarios simultáneos durante ${SEG} s contra ${URL_BASE}`);

  async function usuarioVirtual() {
    while (Date.now() < fin) {
      const ruta = rutas[Math.floor(Math.random() * rutas.length)];
      const t0 = performance.now();
      try {
        const res = await fetch(URL_BASE + ruta, { headers: { Authorization: 'Bearer ' + token } });
        const cuerpo = await res.json();
        if (!res.ok) errores++;
        if (cuerpo.instancia) instancias[cuerpo.instancia] = (instancias[cuerpo.instancia] || 0) + 1;
      } catch { errores++; }
      tiempos.push(performance.now() - t0);
    }
  }
  const t = Date.now();
  await Promise.all(Array.from({ length: Number(CONC) }, usuarioVirtual));
  const dur = (Date.now() - t) / 1000;
  tiempos.sort((a, b) => a - b);
  const p = q => tiempos[Math.min(tiempos.length - 1, Math.floor(q * tiempos.length))].toFixed(0);
  console.table({
    'Solicitudes totales': tiempos.length,
    'Solicitudes/segundo': (tiempos.length / dur).toFixed(1),
    'Latencia p50 (ms)': p(0.5), 'Latencia p95 (ms)': p(0.95), 'Latencia p99 (ms)': p(0.99),
    'Errores': errores, 'Tasa de error (%)': (100 * errores / tiempos.length).toFixed(2),
  });
  if (Object.keys(instancias).length) console.log('Respuestas por instancia (balanceo):', instancias);
})();
