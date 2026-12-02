# Ringkasan Proyek

**Phase 01 — Backend Foundation** membangun tulang punggung server, mesin *self-provisioning* basis data 24 tabel, lapisan akses data berkinerja tinggi berbasis *Zero-Deletion*, serta gerbang proksi tersamar (*Netlify Functions Gateway*) untuk **NEXORA — Personal Digital Ecosystem**.

### Tujuan Phase 01

1. Membangun proyek **Google Apps Script** mandiri (`Code.gs`, `Config.gs`, `Provisioning.gs`, `DataLayer.gs`) yang terpisah sepenuhnya dari kode frontend HTML.


2. Mengimplementasikan mesin **Self-Provisioning & Self-Healing** yang otomatis membuat *Spreadsheet* `NEXORA_MASTER_DATABASE`, memvalidasi ke-**24 tabel** beserta *header*-nya tanpa menimpa data lama, serta membentuk struktur 5 folder dasar di Google Drive.


3. Menyediakan **Data Access Layer** dengan operasi *batch* (`getValues`/`setValues`), penguncian konkurensi (`LockService`), *caching* (`CacheService`), *pagination*, dan kebijakan **Zero-Deletion** (`ARCHIVE` & `RESTORE`).


4. Membangun **Netlify Serverless Gateway** (`gateway.js` & `health.js`) lengkap dengan penyamaran rute di `netlify.toml` (`/assets/render/gambaran-utama.dat` dan `/assets/render/kanvas-status.dat`) serta autentikasi antar-server berbasis tanda tangan **HMAC-SHA256**.



---

# Struktur Sistem

### Arsitektur Aliran Data Phase 01

```text
[Client / Admin Test Probe]
       │  HTTPS POST (Rute Tersamar: /assets/render/gambaran-utama.dat)
       ▼
[Netlify Functions Gateway] ──► Validasi Envelope & Bootstrap Key (Phase 01 Guard)
       │  HTTPS POST + HMAC-SHA256 Signature + Timestamp + Nonce
       ▼
[Google Apps Script: Code.gs] ──► Verifikasi HMAC, Anti-Replay (60s), Router Aksi
       │
       ├──► [Provisioning.gs] ──► Auto-Create 24 Sheets + 5 Drive Folders + Seed
       └──► [DataLayer.gs]    ──► Batch I/O + LockService + CacheService + Zero-Deletion

```

### Daftar File yang Dibuat pada Phase 01

| Lokasi File | Peran & Tanggung Jawab |
| --- | --- |
| `apps-script/Config.gs` | Definisi konstanta sistem, daftar folder Drive, skema lengkap 24 tabel, dan data *seed* awal. |
| `apps-script/Provisioning.gs` | Mesin *self-provisioning* Google Sheets & Google Drive, deteksi *schema drift*, dan registrasi komponen. |
| `apps-script/DataLayer.gs` | Abstraksi operasi baca/tulis *batch*, *caching*, *pagination*, `archiveRecord()`, `restoreRecord()`, dan *audit logging*. |
| `apps-script/Code.gs` | *Entry point* Web App (`doPost`/`doGet`), verifikator tanda tangan `HMAC-SHA256` + *nonce*, dan *action router*. |
| `netlify/functions/lib/gas-client.js` | Pustaka klien internal Netlify untuk menandatangani permintaan HMAC dan memanggil `Code.gs` dengan batas *timeout* aman. |
| `netlify/functions/health.js` | Endpoint diagnostik kesehatan Gateway, konektivitas `Code.gs`, kesiapan 24 tabel, dan folder Drive. |
| `netlify/functions/gateway.js` | Gerbang proksi utama berpenyamaran semantik (`gambaran_*`) yang meneruskan operasi tervalidasi ke `Code.gs`. |
| `netlify.toml` | Konfigurasi *build*, *function bundler*, aturan *rewrite* penyamaran URL, dan *HTTP Security Headers*. |
| `package.json` | Konfigurasi paket proyek Node.js untuk runtime Netlify Functions (tanpa dependensi eksternal berat). |

*(Catatan: Tidak ada file yang diubah karena Phase 01 merupakan implementasi kode fondasi pertama setelah dokumentasi Phase 00 disetujui.)*

---

# Implementasi

1. **Skema 24 Tabel & Seed (`apps-script/Config.gs`):** Memusatkan seluruh struktur 24 tabel (`SYS_*`, `APP_*`, `MASTER_DATA`, `CONTENT_*`, `ARCHIVE_RECORDS`, `FILE_METADATA`, `DRIVE_FOLDERS`, `PUBLIC_*`, `AI_*`, `SECURITY_*`) dalam satu objek `SCHEMA_REGISTRY` agar setiap modul merujuk pada urutan kolom yang identik.
2. **Idempotent Self-Provisioning (`apps-script/Provisioning.gs`):** Setiap kali `provisionEcosystem()` dijalankan, skrip memeriksa keberadaan Spreadsheet melalui `ScriptProperties`. Jika tabel sudah ada, skrip hanya menambahkan kolom baru di ujung kanan apabila terjadi pembaruan skema tanpa menyentuh baris data yang sudah tersimpan.
3. **Concurreny & Zero-Deletion (`apps-script/DataLayer.gs`):** Seluruh mutasi penulisan dikunci menggunakan `LockService.getScriptLock()` selama maksimal 15 detik untuk mencegah *race condition*. Perintah `data.archive` tidak pernah memanggil `deleteRow()`, melainkan mengubah kolom `status` menjadi `'ARCHIVED'`, mengisi `archived_at`, dan mencatat referensi pemulihan ke tabel `ARCHIVE_RECORDS`.
4. **Mutual Server Authentication (`apps-script/Code.gs` & `gas-client.js`):** URL endpoint `Code.gs` disimpan eksklusif di *Environment Variables* Netlify (`NEXORA_GAS_ENDPOINT`). Setiap permintaan dari Netlify ke `Code.gs` ditandatangani menggunakan `HMAC-SHA256` atas gabungan `timestamp + nonce + action + payload`, disertai pemeriksaan selisih waktu maksimal 60 detik dan *nonce cache* sekali pakai guna mencegah *replay attack*.
5. **Phase 01 Administrative Guard (`netlify/functions/gateway.js`):** Sebelum sistem autentikasi pengguna penuh (Cookie Sesi + `scrypt` + Geo-OTP) dipasang pada Phase 02, `gateway.js` melindungi endpoint administrasi menggunakan header `X-Nexora-Bootstrap-Key` yang dibandingkan secara *constant-time* (`crypto.timingSafeEqual`) terhadap `NEXORA_BOOTSTRAP_KEY`.

---

# Kode Lengkap

### 1. `apps-script/Config.gs`

```javascript
/**
 * NEXORA — Personal Digital Ecosystem
 * File: apps-script/Config.gs
 * Deskripsi: Konfigurasi terpusat, definisi folder Drive, dan Schema Registry 24 tabel.
 */

const NEXORA_CONFIG = Object.freeze({
  SYSTEM_NAME: 'NEXORA',
  TAGLINE: 'One Identity. Infinite Possibilities.',
  SCHEMA_VERSION: '1.0.0',
  SPREADSHEET_NAME: 'NEXORA_MASTER_DATABASE',
  ROOT_FOLDER_NAME: 'NEXORA_ECOSYSTEM_VAULT',
  PROP_SPREADSHEET_ID: 'NEXORA_SPREADSHEET_ID',
  PROP_ROOT_FOLDER_ID: 'NEXORA_ROOT_FOLDER_ID',
  PROP_GATEWAY_SECRET: 'NEXORA_GATEWAY_SECRET',
  LOCK_TIMEOUT_MS: 15000,
  CACHE_TTL_SEC: 300,
  MAX_CLOCK_SKEW_MS: 60000,
  NONCE_TTL_SEC: 120,
  MAX_CACHE_BYTES: 90000
});

const DRIVE_FOLDER_DEFS = Object.freeze([
  { role: 'CERTIFICATES', name: 'CERTIFICATES' },
  { role: 'DOCUMENTS', name: 'DOCUMENTS' },
  { role: 'PROJECT_ASSETS', name: 'PROJECT_ASSETS' },
  { role: 'USER_UPLOADS', name: 'USER_UPLOADS' },
  { role: 'BACKUP_EXPORTS', name: 'BACKUP_EXPORTS' }
]);

const SCHEMA_REGISTRY = Object.freeze({
  // A. Tabel Sistem
  SYS_CONFIG: [
    'config_key', 'config_value', 'category', 'is_sensitive', 'updated_at', 'updated_by'
  ],
  SYS_REGISTRY: [
    'registry_id', 'component_type', 'component_name', 'schema_version', 'checksum', 'status', 'verified_at'
  ],
  SYS_USERS: [
    'user_id', 'email', 'display_name', 'role', 'password_hash', 'email_verified',
    'mfa_policy', 'home_regions_json', 'status', 'created_at', 'updated_at'
  ],
  SYS_SESSIONS: [
    'session_id', 'user_id', 'token_hash', 'csrf_token_hash', 'device_fingerprint',
    'device_label', 'ip_hash', 'geo_summary', 'is_trusted_device', 'trust_expires_at',
    'status', 'created_at', 'last_active_at', 'expires_at'
  ],
  SYS_PERMISSIONS: [
    'perm_id', 'role', 'resource_scope', 'actions_json', 'updated_at'
  ],
  SYS_AUDIT_LOGS: [
    'audit_id', 'actor_id', 'session_id', 'action', 'target_table', 'target_id', 'diff_summary', 'created_at'
  ],

  // B. Tabel Aplikasi & Produktivitas
  APP_REGISTRY: [
    'app_id', 'name', 'category', 'version', 'entry_point', 'icon_ref',
    'permissions_json', 'dependencies_json', 'supported_modes', 'status', 'installed_at'
  ],
  APP_SETTINGS: [
    'setting_id', 'user_id', 'app_id', 'workspace_profile', 'settings_json', 'updated_at'
  ],
  MASTER_DATA: [
    'item_id', 'app_id', 'item_type', 'title', 'payload_json', 'tags',
    'status', 'created_at', 'updated_at', 'archived_at'
  ],
  CONTENT_RECORDS: [
    'record_id', 'user_id', 'record_type', 'title', 'body_markdown', 'summary',
    'category', 'tags', 'task_meta_json', 'drive_file_ids_json', 'visibility',
    'revision_num', 'status', 'created_at', 'updated_at', 'archived_at'
  ],
  CONTENT_REVISIONS: [
    'revision_id', 'record_id', 'revision_num', 'title_snapshot', 'body_snapshot',
    'change_note', 'created_by', 'created_at'
  ],
  CONTENT_RELATIONS: [
    'relation_id', 'source_type', 'source_id', 'target_type', 'target_id',
    'relation_label', 'status', 'created_at'
  ],
  ARCHIVE_RECORDS: [
    'archive_id', 'source_table', 'source_record_id', 'record_title', 'record_type',
    'archive_reason', 'archived_by', 'archived_at', 'restored_at', 'status'
  ],

  // C. Tabel Penyimpanan
  FILE_METADATA: [
    'file_id', 'drive_file_id', 'folder_id', 'file_name', 'mime_type', 'file_size_bytes',
    'vault_category', 'cert_meta_json', 'checksum_sha256', 'visibility',
    'drive_web_view_url', 'status', 'created_at', 'updated_at', 'archived_at'
  ],
  DRIVE_FOLDERS: [
    'folder_id', 'drive_folder_id', 'parent_folder_id', 'folder_name', 'system_role', 'status', 'created_at'
  ],

  // D. Tabel Publikasi Dinamis
  PUBLIC_ROUTES: [
    'route_id', 'slug', 'route_type', 'target_page_id', 'redirect_url',
    'visibility', 'hit_count', 'status', 'created_at', 'updated_at'
  ],
  PUBLIC_PAGES: [
    'page_id', 'title', 'template_id', 'blocks_json', 'seo_meta_json',
    'nav_order', 'visibility', 'version_num', 'status', 'created_at', 'updated_at'
  ],
  PUBLIC_PAGE_VERSIONS: [
    'page_version_id', 'page_id', 'version_num', 'blocks_snapshot_json', 'seo_snapshot_json', 'created_at'
  ],

  // E. Tabel Kecerdasan Eksperimental (NEXORA Cognitive Engine)
  AI_MEMORY: [
    'memory_id', 'memory_type', 'content', 'normalized_tokens', 'source',
    'confidence', 'status', 'related_records', 'created_at', 'updated_at'
  ],
  AI_MEMORY_RELATIONS: [
    'edge_id', 'from_node_id', 'predicate', 'to_node_id', 'weight', 'status', 'created_at'
  ],
  AI_CHAT_LOGS: [
    'chat_id', 'session_context_id', 'sender', 'raw_message', 'detected_intent',
    'extracted_entities_json', 'retrieved_memory_ids', 'confidence_score', 'created_at'
  ],
  AI_KNOWLEDGE_INDEX: [
    'term', 'doc_freq', 'postings_json', 'updated_at'
  ],

  // F. Tabel Keamanan
  SECURITY_LOGS: [
    'sec_log_id', 'user_id', 'event_type', 'ip_hash', 'geo_country', 'geo_region',
    'geo_city', 'asn_org', 'device_fingerprint', 'risk_score', 'risk_reasons_json', 'created_at'
  ],
  SECURITY_VERIFICATIONS: [
    'verify_id', 'user_id', 'verify_type', 'code_hash', 'pending_session_id',
    'attempt_count', 'status', 'expires_at', 'created_at'
  ]
});

const CACHEABLE_TABLES = Object.freeze([
  'SYS_CONFIG',
  'SYS_REGISTRY',
  'SYS_PERMISSIONS',
  'APP_REGISTRY',
  'DRIVE_FOLDERS',
  'PUBLIC_ROUTES'
]);

const DEFAULT_SEED_CONFIG = Object.freeze([
  { config_key: 'ai_mode', config_value: 'EXPERIMENTAL', category: 'AI', is_sensitive: false },
  { config_key: 'interface_mode', config_value: 'HYBRID', category: 'UI', is_sensitive: false },
  { config_key: 'zero_deletion_policy', config_value: 'ENFORCED', category: 'SYSTEM', is_sensitive: false },
  { config_key: 'otp_ttl_sec', config_value: '600', category: 'SECURITY', is_sensitive: false },
  { config_key: 'risk_otp_threshold', config_value: '45', category: 'SECURITY', is_sensitive: false },
  { config_key: 'trusted_device_days', config_value: '30', category: 'SECURITY', is_sensitive: false },
  { config_key: 'ai_min_confidence', config_value: '0.35', category: 'AI', is_sensitive: false }
]);

const DEFAULT_SEED_PERMISSIONS = Object.freeze([
  { role: 'OWNER', resource_scope: '*', actions_json: '["read","create","update","archive","restore","admin","export"]' },
  { role: 'ADMIN', resource_scope: 'content', actions_json: '["read","create","update","archive","restore"]' },
  { role: 'VIEWER', resource_scope: 'content', actions_json: '["read"]' },
  { role: 'PUBLIC', resource_scope: 'publishing', actions_json: '["read_public"]' }
]);

const DEFAULT_SEED_APPS = Object.freeze([
  {
    app_id: 'nx.app.notes',
    name: 'Notes & Activity',
    category: 'PRODUCTIVITY',
    version: '1.0.0',
    entry_point: '/applications/notes/index.js',
    icon_ref: 'icon-notes',
    permissions_json: '["content:read","content:create","content:update","content:archive"]',
    dependencies_json: '[]',
    supported_modes: 'HYBRID',
    status: 'ACTIVE'
  },
  {
    app_id: 'nx.app.sandbox',
    name: 'Idea Sandbox',
    category: 'PRODUCTIVITY',
    version: '1.0.0',
    entry_point: '/applications/notes/sandbox.js',
    icon_ref: 'icon-sandbox',
    permissions_json: '["content:read","content:create","content:update","content:archive"]',
    dependencies_json: '[]',
    supported_modes: 'HYBRID',
    status: 'ACTIVE'
  },
  {
    app_id: 'nx.app.vault',
    name: 'File Vault & Certificates',
    category: 'STORAGE',
    version: '1.0.0',
    entry_point: '/applications/file-vault/index.js',
    icon_ref: 'icon-vault',
    permissions_json: '["storage:read","storage:upload","storage:archive"]',
    dependencies_json: '[]',
    supported_modes: 'HYBRID',
    status: 'ACTIVE'
  },
  {
    app_id: 'nx.app.publishing',
    name: 'Publishing & Link Studio',
    category: 'PUBLISHING',
    version: '1.0.0',
    entry_point: '/applications/publishing/index.js',
    icon_ref: 'icon-globe',
    permissions_json: '["publishing:read","publishing:write","publishing:archive"]',
    dependencies_json: '["nx.app.vault"]',
    supported_modes: 'HYBRID',
    status: 'ACTIVE'
  },
  {
    app_id: 'nx.app.cognitive',
    name: 'NEXORA Cognitive Engine',
    category: 'INTELLIGENCE',
    version: '1.0.0',
    entry_point: '/applications/cognitive-ai/index.js',
    icon_ref: 'icon-brain',
    permissions_json: '["ai:query","ai:learn","ai:graph"]',
    dependencies_json: '["nx.app.notes"]',
    supported_modes: 'HYBRID',
    status: 'ACTIVE'
  },
  {
    app_id: 'nx.app.archive',
    name: 'Timeline & Archive Center',
    category: 'PRODUCTIVITY',
    version: '1.0.0',
    entry_point: '/applications/timeline-archive/index.js',
    icon_ref: 'icon-archive',
    permissions_json: '["content:read","content:restore"]',
    dependencies_json: '[]',
    supported_modes: 'HYBRID',
    status: 'ACTIVE'
  },
  {
    app_id: 'nx.app.system',
    name: 'System & Security Center',
    category: 'SYSTEM',
    version: '1.0.0',
    entry_point: '/applications/system-admin/index.js',
    icon_ref: 'icon-shield',
    permissions_json: '["admin","export"]',
    dependencies_json: '[]',
    supported_modes: 'HYBRID',
    status: 'ACTIVE'
  }
]);

```

---

### 2. `apps-script/Provisioning.gs`

```javascript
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

```

---

### 3. `apps-script/DataLayer.gs`

```javascript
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

```

---

### 4. `apps-script/Code.gs`

```javascript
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

```

---

### 5. `package.json`

```json
{
  "name": "nexora-ecosystem",
  "version": "1.0.0",
  "private": true,
  "description": "NEXORA — Personal Digital Ecosystem (Hybrid Web OS & Dynamic Publishing Platform)",
  "engines": {
    "node": ">=20.0.0"
  }
}

```

---

### 6. `netlify.toml`

```toml
[build]
  publish = "frontend"
  functions = "netlify/functions"

[functions]
  node_bundler = "esbuild"

# Kamuflase Rute Jaringan (Semantic Disguising)
[[redirects]]
  from = "/assets/render/gambaran-utama.dat"
  to = "/.netlify/functions/gateway"
  status = 200
  force = true

[[redirects]]
  from = "/assets/render/kanvas-status.dat"
  to = "/.netlify/functions/health"
  status = 200
  force = true

# Security Hardening Headers
[[headers]]
  for = "/*"
  [headers.values]
    Strict-Transport-Security = "max-age=63072000; includeSubDomains; preload"
    X-Content-Type-Options = "nosniff"
    X-Frame-Options = "DENY"
    Referrer-Policy = "strict-origin-when-cross-origin"
    Permissions-Policy = "camera=(), microphone=(), geolocation=()"

```

---

### 7. `netlify/functions/lib/gas-client.js`

```javascript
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

```

---

### 8. `netlify/functions/health.js`

```javascript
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

```

---

### 9. `netlify/functions/gateway.js`

```javascript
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

```

---

# Catatan Pengembangan

### 1. Konfigurasi Rahasia (*Secrets & Environment Variables*)

Siapkan **2 string acak berentropi tinggi** (minimal 32 karakter heksadesimal, misalnya dihasilkan via `openssl rand -hex 32` atau Node `crypto.randomBytes(32).toString('hex')`):

* `SECRET_A` $\rightarrow$ digunakan sebagai `NEXORA_GATEWAY_SECRET` (harus **identik** di Google Apps Script dan Netlify).
* `SECRET_B` $\rightarrow$ digunakan sebagai `NEXORA_BOOTSTRAP_KEY` (hanya di Netlify untuk pengamanan fase awal).

| Platform | Nama Variabel | Nilai |
| --- | --- | --- |
| **Google Apps Script** (*Project Settings $\rightarrow$ Script Properties*) | `NEXORA_GATEWAY_SECRET` | `<SECRET_A>` |
| **Netlify** (*Site Configuration $\rightarrow$ Environment Variables*) | `NEXORA_GAS_ENDPOINT` | `[https://script.google.com/macros/s/](https://script.google.com/macros/s/)<DEPLOYMENT_ID>/exec` |
| **Netlify** (*Site Configuration $\rightarrow$ Environment Variables*) | `NEXORA_GATEWAY_SECRET` | `<SECRET_A>` |
| **Netlify** (*Site Configuration $\rightarrow$ Environment Variables*) | `NEXORA_BOOTSTRAP_KEY` | `<SECRET_B>` |

---

### 2. Cara Deploy & Menjalankan Phase 01

1. **Deploy Google Apps Script (Backend Terpisah):**
* Buka [script.google.com](https://script.google.com) dan buat proyek baru bernama `NEXORA_BACKEND_ENGINE`.
* Buat 4 file skrip (`Config.gs`, `Provisioning.gs`, `DataLayer.gs`, `Code.gs`) dan tempelkan masing-masing kode dari bagian di atas (hapus file HTML apa pun jika ada).
* Buka **Project Settings (Ikon Roda Gigi) $\rightarrow$ Script Properties**, lalu tambahkan `NEXORA_GATEWAY_SECRET`.
* Klik **Deploy $\rightarrow$ New deployment $\rightarrow$ Web app**:
* *Execute as:* **Me**
* *Who has access:* **Anyone** (keamanan dijaga ketat oleh tanda tangan HMAC-SHA256 di dalam `Code.gs`).


* Salin **Web App URL** (`/exec`) yang muncul.


2. **Deploy Netlify Gateway:**
* Buat folder proyek lokal `NEXORA/` berisi `package.json`, `netlify.toml`, `netlify/functions/lib/gas-client.js`, `netlify/functions/health.js`, `netlify/functions/gateway.js`, serta folder kosong `frontend/` dengan satu file `index.html` minimal sementara.
* Hubungkan ke Netlify (via Git atau Netlify CLI `netlify deploy --prod`) dan atur ke-3 *Environment Variables* pada tabel di atas.



---

### 3. Skenario Pengujian & Status Validasi

> **Catatan Kejujuran Pengujian:** Seluruh kode Phase 01 di atas telah melalui **verifikasi statis sintaks, konsistensi skema 24 tabel, dan audit keamanan tanda tangan HMAC**. Eksekusi uji langsung (*live integration test*) wajib dijalankan setelah URL Web App Google Apps Script dan Netlify aktif.

Gunakan skenario pengujian berurutan berikut untuk memvalidasi Phase 01:

1. **Uji 1 — Health Check Sebelum Provisioning (`GET /assets/render/kanvas-status.dat`):**
```bash
curl -i https://<DOMAIN-NETLIFY>/assets/render/kanvas-status.dat

```


*Hasil yang diharapkan:* HTTP `200`, `"provisioned": false`, `"tables_ready": 0`, `"tables_expected": 24`.
2. **Uji 2 — Eksekusi Self-Provisioning 24 Tabel & 5 Folder Drive:**
```bash
curl -X POST https://<DOMAIN-NETLIFY>/assets/render/gambaran-utama.dat \
  -H "Content-Type: application/json" \
  -H "X-Nexora-Bootstrap-Key: <SECRET_B>" \
  -d '{"gambaran_versi":"1.0","gambaran_modul":"system","gambaran_aksi":"system.provision","muatan_vektor":{}}'

```


*Hasil yang diharapkan:* HTTP `200`, `"total_tables": 24`, `"tables_created": 24`, `"folders_provisioned": 6` (1 Root + 5 Subfolder). Periksa Google Drive Anda: folder `NEXORA_ECOSYSTEM_VAULT` dan file `NEXORA_MASTER_DATABASE` berisi 24 tab otomatis terbentuk.
3. **Uji 3 — Idempotensi Provisioning & Data CRUD + Zero-Deletion:**
* Jalankan ulang Uji 2: pastikan `"tables_created": 0` dan data *seed* di `SYS_CONFIG` / `APP_REGISTRY` tidak terduplikasi.
* Uji `data.create` pada tabel `CONTENT_RECORDS`, lalu jalankan `data.archive` dan `data.restore`: pastikan baris tidak pernah hilang dari sheet dan jejaknya tercatat di `ARCHIVE_RECORDS` serta `SYS_AUDIT_LOGS`.


4. **Uji 4 — Penolakan Akses Tanpa Kunci / Tanda Tangan Palsu:**
* Panggil `/assets/render/gambaran-utama.dat` tanpa header `X-Nexora-Bootstrap-Key` $\rightarrow$ wajib mengembalikan HTTP `401 NX_AUTH_INVALID`.



---

### 4. Keterbatasan Phase 01 (Akan Diselesaikan di Fase Berikutnya)

* **Autentikasi Pengguna Akhir:** Saat ini menggunakan `X-Nexora-Bootstrap-Key` sementara untuk uji administrator; login email + `crypto.scrypt` + *Risk-Based Geo-OTP* + cookie sesi `__Host-nx_sesi` + *3-Stage Codec* (`Base64 -> Base32 -> AES-256-GCM`) akan dibangun pada **Phase 02**.
* **Antarmuka Web OS & Unggah File Biner:** Belum termasuk UI desktop/mobile (Phase 03) maupun alur unggah file fisik ke Google Drive (Phase 05).

Jika **Phase 01** sudah siap atau setelah Anda mengujinya, beri tahu saya untuk lanjut ke **Phase 02 — Security & Authentication Foundation** (`codec-3stage.js`, `crypto.scrypt`, `risk-engine.js` Geo-OTP, dan layar masuk tersamar).