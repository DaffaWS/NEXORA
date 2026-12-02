/**
 * NEXORA — Personal Digital Ecosystem
 * File: netlify/functions/lib/gas-client.js
 * Deskripsi: Klien server-to-server terautentikasi HMAC-SHA256 menuju Google Apps Script (Code.gs).
 */

const crypto = require('crypto');

const GAS_TIMEOUT_MS = 8500;

function signGasPayload(secret, timestamp, nonce, action, payload) {
  const canonical = `${timestamp}.${nonce}.${action}.${JSON.stringify(payload || {})}`;
  return crypto
    .createHmac('sha256', secret)
    .update(canonical, 'utf8')
    .digest('hex');
}

async function callGasBackend(action, payload = {}, actorId = 'GATEWAY') {
  const endpoint = process.env.NEXORA_GAS_ENDPOINT;
  const secret = process.env.NEXORA_GATEWAY_SECRET;

  if (!endpoint || !secret) {
    const err = new Error('Konfigurasi environment server belum lengkap (NEXORA_GAS_ENDPOINT / NEXORA_GATEWAY_SECRET).');
    err.code = 'NX_SERVER_MISCONFIGURED';
    err.statusCode = 500;
    throw err;
  }

  const timestamp = Date.now();
  const nonce = crypto.randomUUID();
  const signature = signGasPayload(secret, timestamp, nonce, action, payload);

  const body = JSON.stringify({
    timestamp,
    nonce,
    action,
    actor_id: actorId,
    payload,
    signature
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GAS_TIMEOUT_MS);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body,
      redirect: 'follow',
      signal: controller.signal
    });

    const rawText = await response.text();
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (_) {
      const parseErr = new Error('Respons dari backend Apps Script bukan JSON yang valid.');
      parseErr.code = 'NX_BACKEND_INVALID_RESPONSE';
      parseErr.statusCode = 502;
      throw parseErr;
    }

    if (!response.ok || !parsed.ok) {
      const backendErr = new Error(parsed.error || 'Terjadi kesalahan pada backend engine.');
      backendErr.code = parsed.code || 'NX_BACKEND_ERROR';
      backendErr.statusCode = parsed.code === 'NX_DATA_NOT_FOUND' ? 404 : 400;
      throw backendErr;
    }

    return parsed;
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new Error('Koneksi ke backend engine melebihi batas waktu aman (8.5s).');
      timeoutErr.code = 'NX_GATEWAY_TIMEOUT';
      timeoutErr.statusCode = 504;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  callGasBackend,
  signGasPayload
};

