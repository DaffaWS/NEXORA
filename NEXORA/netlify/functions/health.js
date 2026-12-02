/**
 * NEXORA — Personal Digital Ecosystem
 * File: netlify/functions/health.js
 * Rute Tersamar: /assets/render/kanvas-status.dat
 */

const { callGasBackend } = require('./lib/gas-client');

exports.handler = async function (event) {
  const startMs = Date.now();

  if (event.httpMethod !== 'GET' && event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ok: false,
        kode: 'NX_METHOD_NOT_ALLOWED',
        pesan: 'Metode HTTP tidak diizinkan.'
      })
    };
  }

  try {
    const backendHealth = await callGasBackend('system.health', {}, 'HEALTH_PROBE');

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store'
      },
      body: JSON.stringify({
        ok: true,
        kode: 'NX_OK',
        pesan: 'Ekosistem NEXORA aktif dan terhubung.',
        data: {
          gateway: 'ONLINE',
          backend: backendHealth.data
        },
        meta: {
          gateway_latency_ms: Date.now() - startMs,
          backend_execution_ms: backendHealth.meta ? backendHealth.meta.execution_ms : null,
          timestamp: new Date().toISOString()
        }
      })
    };
  } catch (err) {
    return {
      statusCode: err.statusCode || 500,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store'
      },
      body: JSON.stringify({
        ok: false,
        kode: err.code || 'NX_HEALTH_FAILED',
        pesan: err.message || 'Pemeriksaan kesehatan sistem gagal.',
        meta: {
          gateway_latency_ms: Date.now() - startMs,
          timestamp: new Date().toISOString()
        }
      })
    };
  }
};

