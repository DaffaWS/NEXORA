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

