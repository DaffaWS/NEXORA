<div align="center">

# NEXORA

**One Identity. Infinite Possibilities.**

*Personal Digital Ecosystem: Serverless Backend Foundation & Masked API Gateway*

[![Phase](https://img.shields.io/badge/Phase-01%20Backend%20Foundation-0f172a?style=for-the-badge)](https://github.com)
[![Runtime](https://img.shields.io/badge/Backend-Google%20Apps%20Script-4285F4?style=for-the-badge&logo=google&logoColor=white)](https://script.google.com)
[![Gateway](https://img.shields.io/badge/Gateway-Netlify%20Functions-00C7B7?style=for-the-badge&logo=netlify&logoColor=white)](https://www.netlify.com)
[![Security](https://img.shields.io/badge/Auth-HMAC--SHA256-16a34a?style=for-the-badge)](https://github.com)
[![Policy](https://img.shields.io/badge/Data%20Policy-Zero--Deletion-dc2626?style=for-the-badge)](https://github.com)

</div>

---

## Ringkasan Proyek

**NEXORA** adalah ekosistem digital personal yang dibangun di atas arsitektur *serverless* terpisah antara **Google Apps Script** (lapisan data & otomasi Google Workspace) dan **Netlify Functions** (gerbang proksi tersamar & verifikasi keamanan).

Pada **Phase 01 (Backend Foundation)**, fokus utama proyek ini meliputi:

- **Self-Provisioning & Self-Healing Database:** Otomatis membuat Spreadsheet `NEXORA_MASTER_DATABASE` berisi **24 tabel** terstruktur beserta 5 folder penyimpanan di Google Drive (`NEXORA_ECOSYSTEM_VAULT`) tanpa menimpa data lama.
- **High-Performance Data Layer:** Operasi baca/tulis berbasis *batch* (`getValues`/`setValues`), penguncian konkurensi (`LockService` 15 detik), *caching* (`CacheService`), dan *pagination*.
- **Zero-Deletion Policy:** Tidak ada penghapusan baris permanen (`deleteRow`). Seluruh penghapusan diarahkan menjadi status `ARCHIVED` dan dicatat di `ARCHIVE_RECORDS` serta `SYS_AUDIT_LOGS`.
- **Masked Serverless Gateway:** Endpoint Netlify disamarkan melalui aturan *rewrite* di `netlify.toml` (`/assets/render/gambaran-utama.dat` dan `/assets/render/kanvas-status.dat`) serta dilindungi tanda tangan **HMAC-SHA256** dan anti-replay *nonce* (batas waktu 60 detik).

---

## Arsitektur Sistem

```mermaid
flowchart LR
    Client["Client / Admin Probe"] -->|"HTTPS POST<br/>/assets/render/gambaran-utama.dat"| Gateway["Netlify Functions<br/>gateway.js"]
    Gateway -->|"Validasi Bootstrap Key<br/>& Envelope"| Signer["gas-client.js<br/>HMAC-SHA256 + Nonce"]
    Signer -->|"HTTPS POST + Signature"| GAS["Google Apps Script<br/>Code.gs"]
    GAS -->|"system.provision"| Prov["Provisioning.gs<br/>24 Sheets + 5 Drive Folders"]
    GAS -->|"data.* / audit"| Data["DataLayer.gs<br/>Batch I/O + Lock + Cache"]
```

---

## Struktur Direktori

```text
NEXORA/
├── apps-script/
│   ├── Code.gs              # Entry point Web App (doPost/doGet), verifikasi HMAC & router
│   ├── Config.gs            # Konstanta sistem, definisi folder Drive, & 24 skema tabel
│   ├── DataLayer.gs         # Batch I/O, caching, pagination, & Zero-Deletion (archive/restore)
│   └── Provisioning.gs      # Mesin self-provisioning Sheets & Drive + deteksi schema drift
├── netlify/
│   └── functions/
│       ├── lib/
│       │   └── gas-client.js # Klien internal penandatangan HMAC-SHA256 ke Apps Script
│       ├── gateway.js        # Gerbang proksi utama berpenyamaran semantik
│       └── health.js         # Endpoint diagnostik kesehatan sistem & kesiapan tabel
├── frontend/
│   └── index.html           # Halaman placeholder sementara untuk publish Netlify
├── netlify.toml             # Konfigurasi build, rewrite URL tersamar, & security headers
├── package.json             # Konfigurasi runtime Node.js untuk Netlify Functions
└── mentahan.md              # Dokumentasi spesifikasi teknis lengkap Phase 01
```

---

## Skema 24 Tabel Database

Seluruh struktur tabel didefinisikan secara terpusat di `apps-script/Config.gs` (`SCHEMA_REGISTRY`):

| Kategori | Daftar Tabel |
| --- | --- |
| **A. Sistem & Keamanan Inti** | `SYS_CONFIG`, `SYS_REGISTRY`, `SYS_USERS`, `SYS_SESSIONS`, `SYS_PERMISSIONS`, `SYS_AUDIT_LOGS` |
| **B. Aplikasi & Produktivitas** | `APP_REGISTRY`, `APP_SETTINGS`, `MASTER_DATA`, `CONTENT_RECORDS`, `CONTENT_REVISIONS`, `CONTENT_RELATIONS`, `ARCHIVE_RECORDS` |
| **C. Penyimpanan Drive** | `FILE_METADATA`, `DRIVE_FOLDERS` |
| **D. Publikasi Dinamis** | `PUBLIC_ROUTES`, `PUBLIC_PAGES`, `PUBLIC_PAGE_VERSIONS` |
| **E. Cognitive Engine (AI)** | `AI_MEMORY`, `AI_MEMORY_RELATIONS`, `AI_CHAT_LOGS`, `AI_KNOWLEDGE_INDEX` |
| **F. Log & Verifikasi Keamanan** | `SECURITY_LOGS`, `SECURITY_VERIFICATIONS` |

---

## Panduan Konfigurasi & Deploy

### 1. Siapkan 2 Secret Acak
Buat dua string acak minimal 32 karakter heksadesimal:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

- `SECRET_A` digunakan sebagai `NEXORA_GATEWAY_SECRET` (harus **identik** di Apps Script dan Netlify).
- `SECRET_B` digunakan sebagai `NEXORA_BOOTSTRAP_KEY` (hanya di Netlify untuk guard Phase 01).

### 2. Deploy Google Apps Script
1. Buat proyek baru di [script.google.com](https://script.google.com) bernama `NEXORA_BACKEND_ENGINE`.
2. Salin isi keempat file dari folder `apps-script/` (`Config.gs`, `Provisioning.gs`, `DataLayer.gs`, `Code.gs`).
3. Buka **Project Settings** -> **Script Properties**, tambahkan `NEXORA_GATEWAY_SECRET` dengan nilai `SECRET_A`.
4. Klik **Deploy** -> **New deployment** -> **Web app** (*Execute as*: **Me**, *Who has access*: **Anyone**), lalu salin Web App URL (`/exec`).

### 3. Deploy Netlify Gateway
1. Hubungkan repositori ini ke [app.netlify.com](https://app.netlify.com).
2. Buka **Site configuration** -> **Environment variables** dan tambahkan:
   - `NEXORA_GAS_ENDPOINT`: Web App URL `/exec` dari Apps Script
   - `NEXORA_GATEWAY_SECRET`: `SECRET_A`
   - `NEXORA_BOOTSTRAP_KEY`: `SECRET_B`

---

## Pengujian Endpoint

**Cek Status Kesehatan Gateway:**
```bash
curl -i https://<DOMAIN-NETLIFY>/assets/render/kanvas-status.dat
```

**Jalankan Self-Provisioning (24 Tabel & 5 Folder Drive):**
```bash
curl -X POST https://<DOMAIN-NETLIFY>/assets/render/gambaran-utama.dat \
  -H "Content-Type: application/json" \
  -H "X-Nexora-Bootstrap-Key: <SECRET_B>" \
  -d '{"gambaran_versi":"1.0","gambaran_modul":"system","gambaran_aksi":"system.provision","muatan_vektor":{}}'
```

---

## Roadmap

- [x] **Phase 01:** Backend Foundation, 24-Table Self-Provisioning, Zero-Deletion Data Layer, & Masked Netlify Gateway
- [ ] **Phase 02:** Security & Authentication Foundation (`crypto.scrypt`, Risk-Based Geo-OTP, Session Cookie, & 3-Stage Codec)
- [ ] **Phase 03:** Web OS Interface (Desktop & Mobile)
- [ ] **Phase 05:** Binary File Upload Pipeline ke Google Drive
