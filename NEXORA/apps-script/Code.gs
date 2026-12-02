/**
 * NEXORA — Personal Digital Ecosystem
 * File: apps-script/Code.gs
 * Deskripsi: Entry point Web App API mandiri (tanpa HTML), verifikator HMAC-SHA256, dan router aksi.
 */

function jsonResponse_(payloadObj) {
  return ContentService
    .createTextOutput(JSON.stringify(payloadObj))
    .setMimeType(ContentService.MimeType.JSON);
}

function bytesToHex_(byteArray) {
  return byteArray.map(function (b) {
    const v = (b < 0) ? b + 256 : b;
    return ('0' + v.toString(16)).slice(-2);
  }).join('');
}

function constantTimeEqual_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function verifyGatewayRequest_(envelope) {
  const secret = PropertiesService.getScriptProperties().getProperty(NEXORA_CONFIG.PROP_GATEWAY_SECRET);
  if (!secret) {
    throw new Error('NX_CONFIG_MISSING: NEXORA_GATEWAY_SECRET belum diatur di Script Properties.');
  }

  const timestamp = Number(envelope.timestamp);
  const nonce = String(envelope.nonce || '');
  const action = String(envelope.action || '');
  const signature = String(envelope.signature || '');
  const payload = envelope.payload || {};

  if (!timestamp || !nonce || !action || !signature) {
    throw new Error('NX_AUTH_MALFORMED: Header autentikasi gateway tidak lengkap.');
  }

  const now = Date.now();
  if (Math.abs(now - timestamp) > NEXORA_CONFIG.MAX_CLOCK_SKEW_MS) {
    throw new Error('NX_AUTH_EXPIRED: Timestamp permintaan kedaluwarsa (replay protection).');
  }

  const cache = CacheService.getScriptCache();
  const nonceKey = 'NX_NONCE_' + nonce;
  if (cache.get(nonceKey)) {
    throw new Error('NX_AUTH_REPLAY: Nonce sudah pernah digunakan.');
  }
  cache.put(nonceKey, '1', NEXORA_CONFIG.NONCE_TTL_SEC);

  const canonical = timestamp + '.' + nonce + '.' + action + '.' + JSON.stringify(payload);
  const rawSig = Utilities.computeHmacSha256Signature(canonical, secret, Utilities.Charset.UTF_8);
  const expectedSig = bytesToHex_(rawSig);

  if (!constantTimeEqual_(expectedSig, signature)) {
    throw new Error('NX_AUTH_SIGNATURE_INVALID: Tanda tangan HMAC-SHA256 tidak valid.');
  }
}

function runSystemHealthCheck_() {
  const props = PropertiesService.getScriptProperties();
  const ssId = props.getProperty(NEXORA_CONFIG.PROP_SPREADSHEET_ID);
  const rootFolderId = props.getProperty(NEXORA_CONFIG.PROP_ROOT_FOLDER_ID);
  const expectedTables = Object.keys(SCHEMA_REGISTRY);

  if (!ssId) {
    return {
      provisioned: false,
      spreadsheet_connected: false,
      drive_vault_connected: Boolean(rootFolderId),
      tables_ready: 0,
      tables_expected: expectedTables.length,
      schema_version: NEXORA_CONFIG.SCHEMA_VERSION
    };
  }

  const ss = SpreadsheetApp.openById(ssId);
  const existingSheets = ss.getSheets().map(function (s) { return s.getName(); });
  const readyCount = expectedTables.filter(function (name) {
    return existingSheets.indexOf(name) !== -1;
  }).length;

  return {
    provisioned: readyCount === expectedTables.length,
    spreadsheet_connected: true,
    spreadsheet_id_masked: ssId.slice(0, 6) + '...' + ssId.slice(-4),
    drive_vault_connected: Boolean(rootFolderId),
    tables_ready: readyCount,
    tables_expected: expectedTables.length,
    schema_version: NEXORA_CONFIG.SCHEMA_VERSION
  };
}

function doGet(e) {
  return jsonResponse_({
    ok: true,
    service: 'NEXORA_AUTONOMOUS_ENGINE',
    status: 'ONLINE',
    schema_version: NEXORA_CONFIG.SCHEMA_VERSION,
    timestamp: nowIso_()
  });
}

function doPost(e) {
  const startMs = Date.now();
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error('NX_EMPTY_REQUEST: Body POST kosong.');
    }

    const envelope = JSON.parse(e.postData.contents);
    verifyGatewayRequest_(envelope);

    const action = String(envelope.action);
    const payload = envelope.payload || {};
    const actorId = String(envelope.actor_id || 'GATEWAY');
    let resultData = null;

    switch (action) {
      case 'system.health':
        resultData = runSystemHealthCheck_();
        break;

      case 'system.provision':
        resultData = provisionEcosystem(actorId);
        break;

      case 'data.list':
        resultData = queryRecords(payload);
        break;

      case 'data.get':
        resultData = getRecordById(payload.table, payload.id);
        break;

      case 'data.create':
        resultData = insertRecord(payload.table, payload.record, actorId);
        break;

      case 'data.update':
        resultData = updateRecord(payload.table, payload.id, payload.patch, actorId);
        break;

      case 'data.archive':
        resultData = archiveRecord(payload.table, payload.id, payload.reason, actorId);
        break;

      case 'data.restore':
        resultData = restoreRecord(payload.table, payload.id, actorId);
        break;

      default:
        throw new Error('NX_UNKNOWN_ACTION: Aksi "' + action + '" tidak dikenali.');
    }

    return jsonResponse_({
      ok: true,
      code: 'NX_OK',
      data: resultData,
      meta: {
        execution_ms: Date.now() - startMs,
        timestamp: nowIso_()
      }
    });
  } catch (err) {
    const message = (err && err.message) ? err.message : String(err);
    const codeMatch = message.match(/^(NX_[A-Z0-9_]+):/);
    const errorCode = codeMatch ? codeMatch[1] : 'NX_INTERNAL_ERROR';

    return jsonResponse_({
      ok: false,
      code: errorCode,
      error: message,
      meta: {
        execution_ms: Date.now() - startMs,
        timestamp: nowIso_()
      }
    });
  }
}

