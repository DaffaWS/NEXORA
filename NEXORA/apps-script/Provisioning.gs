/**
 * NEXORA — Personal Digital Ecosystem
 * File: apps-script/Provisioning.gs
 * Deskripsi: Mesin Self-Provisioning Spreadsheet 24 tabel & struktur Google Drive.
 */

function computeSchemaChecksum_(columns) {
  const raw = columns.join('|');
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw, Utilities.Charset.UTF_8);
  return digest.map(function (b) {
    const v = (b < 0) ? b + 256 : b;
    return ('0' + v.toString(16)).slice(-2);
  }).join('');
}

function getOrCreateDriveVault_() {
  const props = PropertiesService.getScriptProperties();
  let rootFolderId = props.getProperty(NEXORA_CONFIG.PROP_ROOT_FOLDER_ID);
  let rootFolder = null;

  if (rootFolderId) {
    try {
      const candidate = DriveApp.getFolderById(rootFolderId);
      if (!candidate.isTrashed()) {
        rootFolder = candidate;
      }
    } catch (err) {
      rootFolder = null;
    }
  }

  if (!rootFolder) {
    const existing = DriveApp.getFoldersByName(NEXORA_CONFIG.ROOT_FOLDER_NAME);
    if (existing.hasNext()) {
      rootFolder = existing.next();
    } else {
      rootFolder = DriveApp.createFolder(NEXORA_CONFIG.ROOT_FOLDER_NAME);
    }
    rootFolderId = rootFolder.getId();
    props.setProperty(NEXORA_CONFIG.PROP_ROOT_FOLDER_ID, rootFolderId);
  }

  const folders = {
    ROOT: {
      role: 'ROOT',
      name: NEXORA_CONFIG.ROOT_FOLDER_NAME,
      drive_folder_id: rootFolderId,
      parent_role: 'DRIVE_ROOT'
    }
  };

  DRIVE_FOLDER_DEFS.forEach(function (def) {
    const subIter = rootFolder.getFoldersByName(def.name);
    let subFolder = subIter.hasNext() ? subIter.next() : rootFolder.createFolder(def.name);
    folders[def.role] = {
      role: def.role,
      name: def.name,
      drive_folder_id: subFolder.getId(),
      parent_role: 'ROOT'
    };
  });

  return folders;
}

function getOrCreateSpreadsheet_(rootDriveFolderId) {
  const props = PropertiesService.getScriptProperties();
  let ssId = props.getProperty(NEXORA_CONFIG.PROP_SPREADSHEET_ID);
  let ss = null;

  if (ssId) {
    try {
      ss = SpreadsheetApp.openById(ssId);
      const file = DriveApp.getFileById(ssId);
      if (file.isTrashed()) {
        ss = null;
      }
    } catch (err) {
      ss = null;
    }
  }

  if (!ss) {
    ss = SpreadsheetApp.create(NEXORA_CONFIG.SPREADSHEET_NAME);
    ssId = ss.getId();
    props.setProperty(NEXORA_CONFIG.PROP_SPREADSHEET_ID, ssId);

    if (rootDriveFolderId) {
      try {
        const ssFile = DriveApp.getFileById(ssId);
        const vaultFolder = DriveApp.getFolderById(rootDriveFolderId);
        ssFile.moveTo(vaultFolder);
      } catch (moveErr) {
        // Tetap aman apabila moveTo dibatasi izin pada beberapa tipe akun
      }
    }
  }

  return ss;
}

function upsertDriveFolderRecords_(ss, folderMap, timestamp) {
  const sheet = ss.getSheetByName('DRIVE_FOLDERS');
  const headers = SCHEMA_REGISTRY.DRIVE_FOLDERS;
  const lastRow = sheet.getLastRow();
  const existingMap = {};

  if (lastRow > 1) {
    const values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
    values.forEach(function (row, idx) {
      existingMap[row[4]] = { rowIndex: idx + 2, rowData: row };
    });
  }

  const rootInternalId = existingMap.ROOT ? existingMap.ROOT.rowData[0] : 'fld_root_001';
  const rowsToAppend = [];

  Object.keys(folderMap).forEach(function (roleKey) {
    const info = folderMap[roleKey];
    const parentId = (roleKey === 'ROOT') ? 'DRIVE_ROOT' : rootInternalId;
    if (existingMap[roleKey]) {
      const targetRow = existingMap[roleKey].rowIndex;
      sheet.getRange(targetRow, 2, 1, 5).setValues([[
        info.drive_folder_id,
        parentId,
        info.name,
        roleKey,
        'ACTIVE'
      ]]);
    } else {
      const internalId = (roleKey === 'ROOT') ? rootInternalId : generateId_('fld');
      rowsToAppend.push([
        internalId,
        info.drive_folder_id,
        parentId,
        info.name,
        roleKey,
        'ACTIVE',
        timestamp
      ]);
    }
  });

  if (rowsToAppend.length > 0) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rowsToAppend.length, headers.length).setValues(rowsToAppend);
  }
}

function upsertSystemRegistry_(ss, folderMap, timestamp) {
  const sheet = ss.getSheetByName('SYS_REGISTRY');
  const headers = SCHEMA_REGISTRY.SYS_REGISTRY;
  const lastRow = sheet.getLastRow();
  const existing = {};

  if (lastRow > 1) {
    const values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
    values.forEach(function (row, idx) {
      const compositeKey = row[1] + ':' + row[2];
      existing[compositeKey] = { rowIndex: idx + 2, rowData: row };
    });
  }

  const rowsToAppend = [];

  Object.keys(SCHEMA_REGISTRY).forEach(function (tableName) {
    const cols = SCHEMA_REGISTRY[tableName];
    const checksum = computeSchemaChecksum_(cols);
    const key = 'TABLE:' + tableName;

    if (existing[key]) {
      const rIdx = existing[key].rowIndex;
      sheet.getRange(rIdx, 4, 1, 4).setValues([[
        NEXORA_CONFIG.SCHEMA_VERSION,
        checksum,
        'READY',
        timestamp
      ]]);
    } else {
      rowsToAppend.push([
        generateId_('reg'),
        'TABLE',
        tableName,
        NEXORA_CONFIG.SCHEMA_VERSION,
        checksum,
        'READY',
        timestamp
      ]);
    }
  });

  Object.keys(folderMap).forEach(function (roleKey) {
    const info = folderMap[roleKey];
    const key = 'DRIVE_FOLDER:' + info.name;
    if (existing[key]) {
      const rIdx = existing[key].rowIndex;
      sheet.getRange(rIdx, 4, 1, 4).setValues([[
        NEXORA_CONFIG.SCHEMA_VERSION,
        info.drive_folder_id,
        'READY',
        timestamp
      ]]);
    } else {
      rowsToAppend.push([
        generateId_('reg'),
        'DRIVE_FOLDER',
        info.name,
        NEXORA_CONFIG.SCHEMA_VERSION,
        info.drive_folder_id,
        'READY',
        timestamp
      ]);
    }
  });

  if (rowsToAppend.length > 0) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rowsToAppend.length, headers.length).setValues(rowsToAppend);
  }
}

function seedInitialDataIfEmpty_(ss, timestamp, actorId) {
  // 1. Seed SYS_CONFIG
  const cfgSheet = ss.getSheetByName('SYS_CONFIG');
  if (cfgSheet.getLastRow() <= 1) {
    const cfgRows = DEFAULT_SEED_CONFIG.map(function (item) {
      return [item.config_key, item.config_value, item.category, item.is_sensitive, timestamp, actorId];
    });
    cfgSheet.getRange(2, 1, cfgRows.length, SCHEMA_REGISTRY.SYS_CONFIG.length).setValues(cfgRows);
  }

  // 2. Seed SYS_PERMISSIONS
  const permSheet = ss.getSheetByName('SYS_PERMISSIONS');
  if (permSheet.getLastRow() <= 1) {
    const permRows = DEFAULT_SEED_PERMISSIONS.map(function (item) {
      return [generateId_('prm'), item.role, item.resource_scope, item.actions_json, timestamp];
    });
    permSheet.getRange(2, 1, permRows.length, SCHEMA_REGISTRY.SYS_PERMISSIONS.length).setValues(permRows);
  }

  // 3. Seed APP_REGISTRY
  const appSheet = ss.getSheetByName('APP_REGISTRY');
  if (appSheet.getLastRow() <= 1) {
    const appRows = DEFAULT_SEED_APPS.map(function (item) {
      return [
        item.app_id, item.name, item.category, item.version, item.entry_point,
        item.icon_ref, item.permissions_json, item.dependencies_json,
        item.supported_modes, item.status, timestamp
      ];
    });
    appSheet.getRange(2, 1, appRows.length, SCHEMA_REGISTRY.APP_REGISTRY.length).setValues(appRows);
  }
}

function provisionEcosystem(actorId) {
  const startMs = Date.now();
  const actor = actorId || 'SYSTEM';
  const lock = LockService.getScriptLock();

  if (!lock.tryLock(NEXORA_CONFIG.LOCK_TIMEOUT_MS)) {
    throw new Error('NX_LOCK_TIMEOUT: Sistem sedang melakukan provisioning paralel.');
  }

  try {
    const timestamp = nowIso_();
    const folderMap = getOrCreateDriveVault_();
    const ss = getOrCreateSpreadsheet_(folderMap.ROOT.drive_folder_id);

    let tablesCreated = 0;
    let columnsAdded = 0;
    const tableNames = Object.keys(SCHEMA_REGISTRY);

    tableNames.forEach(function (tableName) {
      const expectedHeaders = SCHEMA_REGISTRY[tableName];
      let sheet = ss.getSheetByName(tableName);

      if (!sheet) {
        sheet = ss.insertSheet(tableName);
        const headerRange = sheet.getRange(1, 1, 1, expectedHeaders.length);
        headerRange.setValues([expectedHeaders]);
        headerRange.setBackground('#0F172A').setFontColor('#F8FAFC').setFontWeight('bold');
        sheet.setFrozenRows(1);
        tablesCreated++;
      } else {
        const lastCol = Math.max(sheet.getLastColumn(), 1);
        const currentHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String);

        if (currentHeaders.length === 1 && currentHeaders[0] === '') {
          const headerRange = sheet.getRange(1, 1, 1, expectedHeaders.length);
          headerRange.setValues([expectedHeaders]);
          headerRange.setBackground('#0F172A').setFontColor('#F8FAFC').setFontWeight('bold');
          sheet.setFrozenRows(1);
          columnsAdded += expectedHeaders.length;
        } else {
          const missingCols = expectedHeaders.filter(function (col) {
            return currentHeaders.indexOf(col) === -1;
          });
          if (missingCols.length > 0) {
            const startNewCol = currentHeaders.length + 1;
            const addRange = sheet.getRange(1, startNewCol, 1, missingCols.length);
            addRange.setValues([missingCols]);
            addRange.setBackground('#0F172A').setFontColor('#F8FAFC').setFontWeight('bold');
            columnsAdded += missingCols.length;
          }
        }
      }
    });

    // Hapus tab bawaan 'Sheet1' hanya jika kosong dan 24 tabel sudah terbentuk
    const defaultSheet = ss.getSheetByName('Sheet1');
    if (defaultSheet && ss.getSheets().length > tableNames.length && defaultSheet.getLastRow() === 0) {
      ss.deleteSheet(defaultSheet);
    }

    upsertDriveFolderRecords_(ss, folderMap, timestamp);
    upsertSystemRegistry_(ss, folderMap, timestamp);
    seedInitialDataIfEmpty_(ss, timestamp, actor);

    // Bersihkan cache tabel sistem setelah provisioning
    CACHEABLE_TABLES.forEach(function (tbl) {
      invalidateTableCache_(tbl);
    });

    const summary = 'Provisioned ' + tableNames.length + ' tables (created: ' + tablesCreated +
      ', cols_added: ' + columnsAdded + ') & ' + Object.keys(folderMap).length + ' Drive folders.';
    writeAuditLog_(actor, '', 'PROVISION', 'SYS_REGISTRY', ss.getId(), summary);

    return {
      spreadsheet_id: ss.getId(),
      spreadsheet_name: ss.getName(),
      root_folder_id: folderMap.ROOT.drive_folder_id,
      total_tables: tableNames.length,
      tables_created: tablesCreated,
      columns_added: columnsAdded,
      folders_provisioned: Object.keys(folderMap).length,
      schema_version: NEXORA_CONFIG.SCHEMA_VERSION,
      duration_ms: Date.now() - startMs
    };
  } finally {
    lock.releaseLock();
  }
}

