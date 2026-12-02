/**
 * NEXORA — Personal Digital Ecosystem
 * File: apps-script/DataLayer.gs
 * Deskripsi: Abstraksi akses data batch, LockService, CacheService, dan kebijakan Zero-Deletion.
 */

function generateId_(prefix) {
  const tsPart = Date.now().toString(36);
  const randPart = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  return prefix + '_' + tsPart + '_' + randPart;
}

function nowIso_() {
  return new Date().toISOString();
}

function assertValidTable_(tableName) {
  if (!tableName || !SCHEMA_REGISTRY[tableName]) {
    throw new Error('NX_INVALID_TABLE: Tabel "' + tableName + '" tidak terdaftar di Schema Registry.');
  }
  return SCHEMA_REGISTRY[tableName];
}

function getActiveSpreadsheet_() {
  const props = PropertiesService.getScriptProperties();
  const ssId = props.getProperty(NEXORA_CONFIG.PROP_SPREADSHEET_ID);
  if (!ssId) {
    const prov = provisionEcosystem('AUTO_BOOTSTRAP');
    return SpreadsheetApp.openById(prov.spreadsheet_id);
  }
  return SpreadsheetApp.openById(ssId);
}

function getTableSheet_(ss, tableName) {
  let sheet = ss.getSheetByName(tableName);
  if (!sheet) {
    provisionEcosystem('AUTO_HEAL_TABLE');
    sheet = ss.getSheetByName(tableName);
  }
  return sheet;
}

function invalidateTableCache_(tableName) {
  try {
    CacheService.getScriptCache().remove('NX_TBL_' + tableName);
  } catch (err) {
    // Abaikan kesalahan cache non-kritis
  }
}

function readAllRows_(tableName, useCache) {
  const headers = assertValidTable_(tableName);
  const canCache = (useCache !== false) && (CACHEABLE_TABLES.indexOf(tableName) !== -1);
  const cacheKey = 'NX_TBL_' + tableName;
  const cache = CacheService.getScriptCache();

  if (canCache) {
    const cachedRaw = cache.get(cacheKey);
    if (cachedRaw) {
      return { rows: JSON.parse(cachedRaw), cacheHit: true };
    }
  }

  const ss = getActiveSpreadsheet_();
  const sheet = getTableSheet_(ss, tableName);
  const lastRow = sheet.getLastRow();

  if (lastRow <= 1) {
    return { rows: [], cacheHit: false };
  }

  const rawMatrix = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  const records = rawMatrix.map(function (row) {
    const obj = {};
    for (let i = 0; i < headers.length; i++) {
      let val = row[i];
      if (val instanceof Date) {
        val = val.toISOString();
      }
      obj[headers[i]] = val;
    }
    return obj;
  });

  if (canCache) {
    const serialized = JSON.stringify(records);
    if (serialized.length < NEXORA_CONFIG.MAX_CACHE_BYTES) {
      cache.put(cacheKey, serialized, NEXORA_CONFIG.CACHE_TTL_SEC);
    }
  }

  return { rows: records, cacheHit: false };
}

function queryRecords(params) {
  const req = params || {};
  const tableName = req.table;
  const headers = assertValidTable_(tableName);
  const result = readAllRows_(tableName, req.use_cache);
  let items = result.rows;

  const filters = req.filters || {};
  const hasStatusCol = headers.indexOf('status') !== -1;

  // Terapkan aturan Zero-Deletion: sembunyikan ARCHIVED kecuali diminta eksplisit
  if (hasStatusCol && !filters.status && req.include_archived !== true) {
    items = items.filter(function (row) {
      return String(row.status) !== 'ARCHIVED';
    });
  }

  Object.keys(filters).forEach(function (key) {
    if (headers.indexOf(key) !== -1 && filters[key] !== undefined && filters[key] !== null) {
      const targetVal = String(filters[key]);
      items = items.filter(function (row) {
        return String(row[key]) === targetVal;
      });
    }
  });

  if (req.search && String(req.search).trim() !== '') {
    const needle = String(req.search).toLowerCase().trim();
    const searchFields = Array.isArray(req.search_fields) && req.search_fields.length > 0
      ? req.search_fields
      : headers;

    items = items.filter(function (row) {
      return searchFields.some(function (field) {
        return row[field] !== undefined && String(row[field]).toLowerCase().indexOf(needle) !== -1;
      });
    });
  }

  if (req.sort_by && headers.indexOf(req.sort_by) !== -1) {
    const sortField = req.sort_by;
    const dir = (String(req.sort_dir).toLowerCase() === 'asc') ? 1 : -1;
    items.sort(function (a, b) {
      const va = String(a[sortField] || '');
      const vb = String(b[sortField] || '');
      if (va < vb) return -1 * dir;
      if (va > vb) return 1 * dir;
      return 0;
    });
  }

  const total = items.length;
  const limit = Math.min(Math.max(parseInt(req.limit, 10) || 25, 1), 200);
  const page = Math.max(parseInt(req.page, 10) || 1, 1);
  const totalPages = Math.max(Math.ceil(total / limit), 1);
  const offset = (page - 1) * limit;
  const pagedItems = items.slice(offset, offset + limit);

  return {
    items: pagedItems,
    pagination: {
      page: page,
      limit: limit,
      total: total,
      total_pages: totalPages
    },
    cache_hit: result.cacheHit
  };
}

function getRecordById(tableName, idValue) {
  const headers = assertValidTable_(tableName);
  const pkField = headers[0];
  const result = readAllRows_(tableName, true);
  const found = result.rows.find(function (row) {
    return String(row[pkField]) === String(idValue);
  });

  if (!found) {
    throw new Error('NX_DATA_NOT_FOUND: Record "' + idValue + '" tidak ditemukan pada ' + tableName);
  }
  return found;
}

function insertRecord(tableName, dataObj, actorId) {
  const headers = assertValidTable_(tableName);
  if (!dataObj || typeof dataObj !== 'object') {
    throw new Error('NX_INVALID_PAYLOAD: Objek record wajib diisi.');
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(NEXORA_CONFIG.LOCK_TIMEOUT_MS)) {
    throw new Error('NX_LOCK_TIMEOUT: Server sibuk, silakan coba sesaat lagi.');
  }

  try {
    const ss = getActiveSpreadsheet_();
    const sheet = getTableSheet_(ss, tableName);
    const ts = nowIso_();
    const pkField = headers[0];
    const record = Object.assign({}, dataObj);

    if (!record[pkField]) {
      record[pkField] = generateId_(tableName.slice(0, 3).toLowerCase());
    }
    if (headers.indexOf('created_at') !== -1 && !record.created_at) {
      record.created_at = ts;
    }
    if (headers.indexOf('updated_at') !== -1) {
      record.updated_at = ts;
    }
    if (headers.indexOf('status') !== -1 && !record.status) {
      record.status = 'ACTIVE';
    }

    const rowValues = headers.map(function (col) {
      const val = record[col];
      if (val === undefined || val === null) return '';
      if (typeof val === 'object') return JSON.stringify(val);
      return val;
    });

    sheet.getRange(sheet.getLastRow() + 1, 1, 1, headers.length).setValues([rowValues]);
    invalidateTableCache_(tableName);

    if (tableName !== 'SYS_AUDIT_LOGS') {
      writeAuditLog_(actorId || 'SYSTEM', '', 'CREATE', tableName, String(record[pkField]), 'Created record in ' + tableName);
    }

    return record;
  } finally {
    lock.releaseLock();
  }
}

function updateRecord(tableName, idValue, patchObj, actorId) {
  const headers = assertValidTable_(tableName);
  const pkField = headers[0];

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(NEXORA_CONFIG.LOCK_TIMEOUT_MS)) {
    throw new Error('NX_LOCK_TIMEOUT: Server sibuk, silakan coba sesaat lagi.');
  }

  try {
    const ss = getActiveSpreadsheet_();
    const sheet = getTableSheet_(ss, tableName);
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) {
      throw new Error('NX_DATA_NOT_FOUND: Tabel kosong.');
    }

    const matrix = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
    let targetIdx = -1;
    for (let i = 0; i < matrix.length; i++) {
      if (String(matrix[i][0]) === String(idValue)) {
        targetIdx = i;
        break;
      }
    }

    if (targetIdx === -1) {
      throw new Error('NX_DATA_NOT_FOUND: Record "' + idValue + '" tidak ditemukan.');
    }

    const currentRow = matrix[targetIdx];
    const updatedObj = {};
    const changedCols = [];

    headers.forEach(function (col, colIdx) {
      let val = currentRow[colIdx];
      if (val instanceof Date) val = val.toISOString();

      if (col !== pkField && col !== 'created_at' && Object.prototype.hasOwnProperty.call(patchObj, col)) {
        const incoming = patchObj[col];
        val = (typeof incoming === 'object' && incoming !== null) ? JSON.stringify(incoming) : incoming;
        changedCols.push(col);
      }
      updatedObj[col] = val;
    });

    if (headers.indexOf('updated_at') !== -1) {
      updatedObj.updated_at = nowIso_();
    }

    const newRowValues = headers.map(function (col) {
      return (updatedObj[col] === undefined || updatedObj[col] === null) ? '' : updatedObj[col];
    });

    sheet.getRange(targetIdx + 2, 1, 1, headers.length).setValues([newRowValues]);
    invalidateTableCache_(tableName);

    writeAuditLog_(
      actorId || 'SYSTEM',
      '',
      'UPDATE',
      tableName,
      String(idValue),
      'Updated fields: ' + changedCols.join(', ')
    );

    return updatedObj;
  } finally {
    lock.releaseLock();
  }
}

function archiveRecord(tableName, idValue, reason, actorId) {
  const headers = assertValidTable_(tableName);
  if (headers.indexOf('status') === -1) {
    throw new Error('NX_UNSUPPORTED_ARCHIVE: Tabel ' + tableName + ' tidak memiliki kolom status.');
  }

  const ts = nowIso_();
  const patch = { status: 'ARCHIVED' };
  if (headers.indexOf('archived_at') !== -1) {
    patch.archived_at = ts;
  }

  const archivedItem = updateRecord(tableName, idValue, patch, actorId);
  const titleGuess = archivedItem.title || archivedItem.file_name || archivedItem.slug ||
    archivedItem.display_name || archivedItem.content || String(idValue);
  const typeGuess = archivedItem.record_type || archivedItem.vault_category ||
    archivedItem.route_type || archivedItem.memory_type || tableName;

  const archiveEntry = insertRecord('ARCHIVE_RECORDS', {
    archive_id: generateId_('arc'),
    source_table: tableName,
    source_record_id: String(idValue),
    record_title: String(titleGuess).slice(0, 140),
    record_type: String(typeGuess),
    archive_reason: reason || 'Archived by user',
    archived_by: actorId || 'SYSTEM',
    archived_at: ts,
    restored_at: '',
    status: 'ARCHIVED'
  }, actorId);

  writeAuditLog_(actorId || 'SYSTEM', '', 'ARCHIVE', tableName, String(idValue), 'Soft-archived -> ' + archiveEntry.archive_id);

  return {
    archived_record: archivedItem,
    archive_entry: archiveEntry
  };
}

function restoreRecord(tableName, idValue, actorId) {
  const headers = assertValidTable_(tableName);
  if (headers.indexOf('status') === -1) {
    throw new Error('NX_UNSUPPORTED_RESTORE: Tabel ' + tableName + ' tidak mendukung pemulihan arsip.');
  }

  const ts = nowIso_();
  const patch = { status: 'ACTIVE' };
  if (headers.indexOf('archived_at') !== -1) {
    patch.archived_at = '';
  }

  const restoredItem = updateRecord(tableName, idValue, patch, actorId);

  // Perbarui entri aktif di ARCHIVE_RECORDS jika ada
  const archiveSearch = queryRecords({
    table: 'ARCHIVE_RECORDS',
    filters: {
      source_table: tableName,
      source_record_id: String(idValue),
      status: 'ARCHIVED'
    },
    limit: 5
  });

  archiveSearch.items.forEach(function (arc) {
    updateRecord('ARCHIVE_RECORDS', arc.archive_id, {
      status: 'RESTORED',
      restored_at: ts
    }, actorId);
  });

  writeAuditLog_(actorId || 'SYSTEM', '', 'RESTORE', tableName, String(idValue), 'Restored record from archive');

  return restoredItem;
}

function writeAuditLog_(actorId, sessionId, action, targetTable, targetId, diffSummary) {
  try {
    const ss = getActiveSpreadsheet_();
    const sheet = ss.getSheetByName('SYS_AUDIT_LOGS');
    if (!sheet) return;

    const row = [
      generateId_('aud'),
      actorId || 'SYSTEM',
      sessionId || '',
      action,
      targetTable,
      targetId || '',
      String(diffSummary || '').slice(0, 500),
      nowIso_()
    ];
    sheet.getRange(sheet.getLastRow() + 1, 1, 1, row.length).setValues([row]);
  } catch (err) {
    // Audit logger tidak boleh menjatuhkan transaksi utama
  }
}

