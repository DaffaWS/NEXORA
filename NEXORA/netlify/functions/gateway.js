/**
 * NEXORA — Personal Digital Ecosystem
 * File: netlify/functions/gateway.js
 * Rute Tersamar: /assets/render/gambaran-utama.dat
 * Deskripsi: Gerbang proksi utama berpenyamaran semantik antara Frontend dan Code.gs.
 */

const crypto = require('crypto');
const { callGasBackend } = require('./lib/gas-client');

const ALLOWED_PHASE01_ACTIONS = new Set([
  'system.health',
  'system.provision',
  'data.list',
  'data.get',
  'data.create',
  'data.update',
  'data.archive',
  'data.restore'
]);

function constantTimeSecretCheck(provided, expected) {
  if (!provided || !expected) return false;
  const bufA = Buffer.from(String(provided), 'utf8');
  const bufB = Buffer.from(String(expected), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function buildJsonResponse(statusCode, bodyObj) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store'
    },
    body: JSON.stringify(bodyObj)
  };
}

exports.handler = async function (event) {
  const startMs = Date.now();

  if (event.httpMethod !== 'POST') {
    return buildJsonResponse(405, {
      ok: false,
      kode: 'NX_METHOD_NOT_ALLOWED',
      pesan: 'Hanya menerima permintaan POST.'
    });
  }

  // Guard Administratif Phase 01 (akan diperluas dengan Cookie Sesi + 3x Codec pada Phase 02)
  const expectedBootstrapKey = process.env.NEXORA_BOOTSTRAP_KEY;
  const providedKey = event.headers['x-nexora-bootstrap-key'] || event.headers['X-Nexora-Bootstrap-Key'];

  if (!constantTimeSecretCheck(providedKey, expectedBootstrapKey)) {
    return buildJsonResponse(401, {
      ok: false,
      kode: 'NX_AUTH_INVALID',
      pesan: 'Otorisasi gerbang ditolak.'
    });
  }

  let envelope;
  try {
    envelope = JSON.parse(event.body || '{}');
  } catch (_) {
    return buildJsonResponse(400, {
      ok: false,
      kode: 'NX_INVALID_JSON',
      pesan: 'Format muatan JSON tidak valid.'
    });
  }

  const action = String(envelope.gambaran_aksi || '');
  const payload = envelope.muatan_vektor || {};

  if (!ALLOWED_PHASE01_ACTIONS.has(action)) {
    return buildJsonResponse(403, {
      ok: false,
      kode: 'NX_ACTION_FORBIDDEN',
      pesan: `Aksi "${action}" tidak diizinkan pada gerbang ini.`
    });
  }

  try {
    const gasResult = await callGasBackend(action, payload, 'OWNER_BOOTSTRAP');

    return buildJsonResponse(200, {
      ok: true,
      kode: 'NX_OK',
      pesan: 'Permintaan berhasil diproses.',
      data: gasResult.data,
      meta: {
        gateway_latency_ms: Date.now() - startMs,
        backend_execution_ms: gasResult.meta ? gasResult.meta.execution_ms : null,
        timestamp: new Date().toISOString()
      }
    });
  } catch (err) {
    return buildJsonResponse(err.statusCode || 500, {
      ok: false,
      kode: err.code || 'NX_GATEWAY_ERROR',
      pesan: err.message || 'Gagal memproses permintaan ke backend.',
      meta: {
        gateway_latency_ms: Date.now() - startMs,
        timestamp: new Date().toISOString()
      }
    });
  }
};

