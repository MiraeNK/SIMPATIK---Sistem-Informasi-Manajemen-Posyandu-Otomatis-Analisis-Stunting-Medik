# SIMPATIK Posyandu

**Portal web, REST API, dan paket deployment Docker untuk pelayanan balita di Posyandu Tulip RW 18, Kelurahan Citeureup.**

SIMPATIK membantu kader, bidan, petugas KMS, dan admin mengelola sasaran bulanan, memantau pertumbuhan balita, serta menyiapkan laporan Posyandu. Petugas lapangan mencatat pengukuran melalui aplikasi Android yang terhubung ke REST API ini.

---

## Alur pelayanan

1. **Siapkan sasaran.** Admin meninjau dan menerbitkan daftar sasaran bulanan dari berkas Excel. Petugas mencetak kartu balita dengan kode QR dari portal.
2. **Catat kunjungan dan pengukuran.** Petugas menggunakan aplikasi Android untuk memindai kartu, mengelola antrean, dan mencatat hasil ukur.
3. **Tinjau hasil di web.** Petugas Kartu Menuju Sehat (KMS) melihat hasil dan grafik pertumbuhan, lalu mengonfirmasi setelah edukasi kepada keluarga.
4. **Susun laporan.** Portal menyediakan rekap cakupan penimbangan, rekap per meja KMS, tumbuh kembang, status gizi, dan ekspor Excel (termasuk laporan **F1 Gizi** serta **Data Sasaran** terisi).

---

## Mulai cepat dengan Docker (Disarankan untuk server baru)

Seluruh stack (PostgreSQL 17, migrasi otomatis `001`–`042`, pengisian standar WHO LMS 906 baris, bootstrap admin awal, REST API Node.js 24, dan Web Portal React) dikemas dalam satu `docker-compose.yml`.

```bash
git clone https://github.com/MiraeNK/SIMPATIK---Sistem-Informasi-Manajemen-Posyandu-Otomatis-Analisis-Stunting-Medik.git simpatik
cd simpatik
cp .env.example .env
# Edit .env: minimal isi POSTGRES_PASSWORD, LEMBAR_RAHASIA, dan BOOTSTRAP_ADMIN_*
docker compose up -d --build
```

Setelah container `db` dan `app` berstatus `healthy`, verifikasi layanan:

```bash
curl http://127.0.0.1:4321/api/v1/kesehatan
curl http://127.0.0.1:4321/api/v1/info
```

### Profil deployment opsional

| Skenario | Perintah |
| --- | --- |
| Langsung / LAN (HTTP) | `docker compose up -d --build` |
| Domain publik + SSL otomatis (Caddy) | `docker compose --profile caddy up -d --build` |
| Cloudflare Named Tunnel (tanpa buka port) | `docker compose --profile tunnel up -d --build` |
| Database eksternal (Supabase / PostgreSQL kampus) | `docker compose -f docker-compose.yml -f docker-compose.external-db.yml up -d --build` |

Panduan lengkap instalasi server, topologi Nginx/Caddy/Tunnel, backup/restore, dan pemecahan masalah tersedia di **[Panduan Docker & Integrasi Server](docs/panduan-docker-dan-integrasi.md)**.

---

## Konfigurasi domain & base link REST API

API dirancang *auto-aware* sehingga pergantian domain tidak memerlukan perubahan kode web:

| Komponen | Cara Kerja |
| --- | --- |
| **Web Portal** | Menggunakan path relatif (`/api/...`, `/api/v1/...`), otomatis mengikuti domain aktif. |
| **REST API (`PUBLIC_BASE_URL`)** | Cukup ubah `PUBLIC_BASE_URL=https://domain-baru.ac.id` di `.env` lalu restart container `app`. Jika kosong, API mendeteksi otomatis dari header reverse proxy (`Host`, `X-Forwarded-Proto`). |
| **Discovery (`GET /api/v1/info`)** | Mengembalikan metadata publik `baseUrl`, `apiBaseUrl`, `authBaseUrl`, `mode`, `serverFailover`, dan peta seluruh endpoint tanpa membocorkan rahasia. |
| **Failover Android (`GET /api/v1/aplikasi/server`)** | Otomatis menurunkan `https://<PUBLIC_BASE_URL>/api/v1` (ditambah entri opsional `SERVER_PUBLIK`) untuk aplikasi tablet Android. |
| **Cookie Sesi (`COOKIE_SECURE=auto`)** | Aktif otomatis saat HTTPS dan nonaktif saat HTTP lokal/LAN. |

Rincian lengkap seluruh endpoint tersedia di **[Kontrak REST API (v3.0)](docs/SIMPATIK_Posyandu_REST_API_Contract.md)**.

---

## Isi repositori

| Lokasi | Isi |
| --- | --- |
| [`client/`](client/) | Portal web React, TypeScript, Tailwind CSS, dan Vite. |
| [`server/`](server/) | REST API Node.js 24, Express 5, TypeScript, PostgreSQL, migrasi `001`–`042`, dan bootstrap awal. |
| [`docker/`](docker/) | `entrypoint.sh` (tunggu DB, migrasi, seed LMS, bootstrap, start API) dan `Caddyfile`. |
| [`Dockerfile`](Dockerfile) | Build multi-stage `node:24-alpine` (build web + runtime non-root). |
| [`docker-compose.yml`](docker-compose.yml) | Orkestrasi PostgreSQL + App + profil opsional `caddy` & `tunnel`. |
| [`docker-compose.external-db.yml`](docker-compose.external-db.yml) | Override untuk memakai database eksternal (mis. Supabase / DB kampus). |
| [`.env.example`](.env.example) | Template konfigurasi Docker lengkap dengan penjelasan setiap variabel. |
| [`docs/`](docs/README.md) | Peta dokumentasi, panduan dosen/integrasi, arsitektur, kontrak API, komponen web, dan rujukan. |

Aplikasi Android menggunakan REST API ini dan dikembangkan pada repositori terpisah.

---

## Coba demo (tanpa database)

Siapkan **Node.js 24+**, lalu jalankan dari akar repo:

```sh
npm --prefix client ci
npm --prefix client run demo
```

Buka alamat yang ditampilkan Vite. Demo memakai data contoh teranonimisasi; panduan pengenalan produk tersedia di [Mulai di sini](docs/mulai-di-sini.md).

---

## Jalankan untuk pengembangan lokal

Siapkan **Node.js 24+** dan Docker yang sedang berjalan. Salin `server/.env.example` menjadi `server/.env`, lalu jalankan:

```sh
npm --prefix server ci
npm --prefix client ci
npm --prefix server run db:up -- --wait
npm --prefix server run migrate
npm --prefix server run seed
```

Buat akun contoh lokal (minimal 8 karakter):

```bash
SANDI='GantiSandiLokal!2026' npm --prefix server run seed:contoh
```

```powershell
$env:SANDI = 'GantiSandiLokal!2026'
npm --prefix server run seed:contoh
Remove-Item Env:SANDI
```

Jalankan API dan Web di dua terminal terpisah:

| Terminal | Perintah | Alamat |
| --- | --- | --- |
| API | `npm --prefix server run dev` | `http://127.0.0.1:4321` |
| Web | `npm --prefix client run dev` | `http://localhost:5173` |

Untuk pengujian di jaringan Wi-Fi lokal bersama tablet Android, ikuti [Panduan server LAN](docs/menjalankan-server-lan.md).

### Pemeriksaan & pengujian

```sh
npm --prefix client test
npm --prefix client run types:check
npm --prefix client run lint:check
npm --prefix client run build

npm --prefix server run types:check
npm --prefix server test
```

---

## Peta dokumentasi untuk dosen & integrator

1. **[Panduan Docker & Integrasi Server](docs/panduan-docker-dan-integrasi.md)** — panduan utama deploy server baru, HTTPS Caddy/Nginx/Tunnel, ganti domain, backup/restore.
2. **[Kontrak REST API (v3.0)](docs/SIMPATIK_Posyandu_REST_API_Contract.md)** — spesifikasi lengkap endpoint, autentikasi, RBAC, discovery `GET /api/v1/info`, dan alur request.
3. **[Arsitektur & Serah Terima Sistem](docs/arsitektur-sistem-handover.md)** — arsitektur keseluruhan, lapisan backend/frontend, keamanan, dan jejak audit.
4. **[Komponen Web Portal](docs/SIMPATIK_Posyandu_Web_Components.md)** — struktur modular frontend dan pemetaan komponen ke API.
5. **[Skema Basis Data](docs/database.md)** — tabel, relasi, dan prinsip perancangan PostgreSQL.
6. **[Panduan Serah-Terima Server](docs/panduan-serah-terima-server.md)** — praktik keamanan operasional dan pengelolaan non-Docker.
7. **[Indeks Dokumentasi Lengkap](docs/README.md)** — daftar seluruh rujukan, PRD, ADR, dan arsip riwayat.

---

## Lisensi

Proyek ini dilisensikan di bawah [Lisensi MIT](LICENSE).
