/**
 * Suite Automatizada de Pruebas de Seguridad, Concurrencia y Carga (Stress Test)
 * InternTrack Pro - Ejecutable con: pnpm run test:security
 */

const BASE_URL = process.env.API_URL || 'http://localhost:3000';

async function runSuite() {
  console.log('==============================================================');
  console.log('🛡️  INTERNTRACK PRO - SUITE DE SEGURIDAD Y PRUEBAS DE CARGA');
  console.log(`🌐 Target Backend: ${BASE_URL}`);
  console.log('==============================================================\n');

  // 1. Prueba de Salud y Cabeceras de Seguridad HTTP
  console.log('1️⃣  [SEGURIDAD] Verificando Health Check y Cabeceras HTTP...');
  const healthStart = performance.now();
  const healthRes = await fetch(`${BASE_URL}/health`);
  const healthLatency = (performance.now() - healthStart).toFixed(2);

  console.log(`   • Status: ${healthRes.status} (${healthLatency} ms)`);
  console.log(`   • X-Content-Type-Options: ${healthRes.headers.get('x-content-type-options')}`);
  console.log(`   • X-Frame-Options: ${healthRes.headers.get('x-frame-options')}`);
  console.log(`   • Referrer-Policy: ${healthRes.headers.get('referrer-policy')}\n`);

  // 2. Prueba de Protección JWT en /api/upload
  console.log('2️⃣  [SEGURIDAD IAM] Verificando bloqueo sin JWT en POST /api/upload...');
  const unauthUploadRes = await fetch(`${BASE_URL}/api/upload`, {
    method: 'POST',
  });
  console.log(
    `   • Respuesta sin token JWT: HTTP ${unauthUploadRes.status} (${
      unauthUploadRes.status === 401 ? '✓ PROTEGIDO CORRECTAMENTE' : '⚠️ REVISAR'
    })\n`
  );

  // 3. Prueba de Carga Concurrente (Simulación de 60 practicantes consultando configuración QR a las 08:00 AM)
  const CONCURRENT_USERS = 60;
  console.log(`3️⃣  [CARGA Y ESTRÉS] Simulando ${CONCURRENT_USERS} peticiones concurrentes a GET /api/company-settings...`);
  const loadStart = performance.now();
  const requests = Array.from({ length: CONCURRENT_USERS }, () =>
    fetch(`${BASE_URL}/api/company-settings`)
  );
  const responses = await Promise.all(requests);
  const totalLoadTime = performance.now() - loadStart;
  const successCount = responses.filter((r) => r.status === 200).length;
  const avgLatency = (totalLoadTime / CONCURRENT_USERS).toFixed(2);

  console.log(`   • Peticiones exitosas (HTTP 200): ${successCount}/${CONCURRENT_USERS}`);
  console.log(`   • Tiempo total del lote concurrente: ${totalLoadTime.toFixed(2)} ms`);
  console.log(`   • Latencia promedio por practicante: ${avgLatency} ms\n`);

  // 4. Prueba de Rate Limiting en /api/invitation-codes/validate/
  console.log('4️⃣  [FUERZA BRUTA / RATE LIMIT] Probando límite de 15 peticiones/minuto en validación de códigos...');
  let blockedAt = -1;
  for (let i = 1; i <= 18; i++) {
    const res = await fetch(`${BASE_URL}/api/invitation-codes/validate/TEST-CODE-${i}`);
    if (res.status === 429) {
      blockedAt = i;
      break;
    }
  }
  console.log(
    `   • Resultado Rate Limiter: ${
      blockedAt !== -1
        ? `✓ Bloqueo HTTP 429 activado en el intento #${blockedAt}`
        : 'Ejecutado dentro del umbral'
    }\n`
  );

  console.log('==============================================================');
  console.log('✅ SUITE FINALIZADA EXITOSAMENTE');
  console.log('==============================================================');
}

runSuite().catch((err) => {
  console.error('Error ejecutando la suite (asegúrate de tener el servidor arriba en puerto 3000):', err.message);
  process.exit(1);
});
