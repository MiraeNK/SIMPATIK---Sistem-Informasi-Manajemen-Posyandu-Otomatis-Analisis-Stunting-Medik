# Panduan Docker dan Integrasi Server

Panduan ini disusun untuk dosen pembimbing, administrator server kampus, atau tim penerus yang akan memasang, mengintegrasikan, dan memelihara **SIMPATIK Posyandu** pada server baru menggunakan **Docker Compose**.

Satu perintah Docker Compose menjalankan seluruh stack secara terpadu:

- **PostgreSQL 17** (`db`) dengan volume data persisten (`simpatik_pgdata`).
- **Migrasi skema otomatis** (`001` sampai `042`) dan pengisian tabel acuan **WHO LMS (906 baris)** saat container `app` mulai.
- **Bootstrap awal Posyandu & akun admin pertama** (idempoten, aman dijalankan berulang kali).
- **REST API Node.js 24 / Express** sekaligus penyaji **Web Portal React SPA** pada satu porta (`4321`).
- **Profil opsional HTTPS otomatis** menggunakan **Caddy** (`--profile caddy`) atau **Cloudflare Named Tunnel** (`--profile tunnel`).

---

## 1. Prasyarat Server

- **Docker Engine** versi 24+ dan **Docker Compose v2** (`docker compose version`).
- Minimal **2 vCPU**, **2 GB RAM**, dan **10 GB ruang penyimpanan** kosong.
- Domain publik (opsional, untuk akses HTTPS di internet; tidak wajib untuk uji coba lokal/LAN).
- Jika memakai profil `caddy`: porta TCP `80` dan `443` terbuka di firewall server, dan record DNS `A`/`AAAA` domain mengarah ke IP server.
- Jika memakai profil `tunnel`: tidak perlu membuka porta masuk di firewall/router; cukup menyiapkan token Cloudflare Named Tunnel.

---

## 2. Mulai Cepat (3 Langkah)

```bash
git clone https://github.com/MiraeNK/SIMPATIK---Sistem-Informasi-Manajemen-Posyandu-Otomatis-Analisis-Stunting-Medik.git simpatik
cd simpatik
cp .env.example .env
```

Sunting `.env` dan minimal isi nilai berikut:

1. `POSTGRES_PASSWORD` — kata sandi kuat (hindari karakter khusus URL `@`, `:`, `/`, `?`).
2. `LEMBAR_RAHASIA` — kunci acak minimal 32 karakter untuk menandatangani tautan Lembar Hasil orang tua:
   ```bash
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```
3. `BOOTSTRAP_ADMIN_USERNAME` dan `BOOTSTRAP_ADMIN_PASSWORD` — kredensial akun superadmin pertama (minimal 8 karakter, bukan sandi umum, dan tidak memuat username/nama).

Jalankan stack:

```bash
docker compose up -d --build
docker compose ps
```

Periksa log inisialisasi (migrasi, WHO LMS, dan bootstrap admin):

```bash
docker compose logs -f app
```

Verifikasi bahwa sistem siap:

```bash
curl http://127.0.0.1:4321/api/v1/kesehatan
curl http://127.0.0.1:4321/api/v1/info
```

Web Portal langsung dapat diakses di `http://<ip-server>:4321`.

> **Catatan keamanan:** Jangan pernah melakukan `git commit` pada file `.env` atau `server/.env`. Keduanya sudah tercantum dalam `.gitignore`.

---

## 3. Daftar Variabel Lingkungan (`.env`)

Seluruh konfigurasi terpusat pada satu file `.env` di akar repo (template tersedia di [`.env.example`](../.env.example)).

### 3.1 Domain & Base Link REST API

| Variabel | Bawaan | Keterangan |
|---|---|---|
| `PUBLIC_BASE_URL` | *(kosong)* | Origin publik kanonik tanpa path dan tanpa `/` di akhir (contoh: `https://simpatik.kampus.ac.id`). Bila diisi, otomatis dipakai oleh `GET /api/v1/info` dan ditambahkan ke daftar server APK di `GET /api/v1/aplikasi/server`. Bila kosong, API mendeteksi otomatis dari header `Host` dan `X-Forwarded-Proto`. |
| `SERVER_PUBLIK` | *(kosong)* | Daftar alamat failover HTTPS `/api/v1` dipisah koma untuk aplikasi Android (maks. 10). Kosongkan jika hanya 1 server dan `PUBLIC_BASE_URL` sudah HTTPS. |
| `CORS_ALLOWED_ORIGINS` | *(kosong)* | Origin frontend tambahan untuk CORS `/api/v1` (dipisah koma). Kosongkan jika Web Portal dan API berada di satu domain (default Docker). |
| `VITE_ALAMAT_PUBLIK` | *(kosong)* | Override alamat portal untuk tautan WhatsApp orang tua (disuntikkan saat `docker compose build`). Bila kosong, browser otomatis memakai `window.location.origin`. |

### 3.2 Server & Keamanan

| Variabel | Bawaan | Keterangan |
|---|---|---|
| `APP_BIND_HOST` | `0.0.0.0` | Alamat bind host untuk porta `APP_PORT`. Ubah ke `127.0.0.1` bila hanya ingin diakses lewat reverse proxy/tunnel di server yang sama. |
| `APP_PORT` | `4321` | Porta host yang diteruskan ke porta `4321` container `app`. |
| `SERVER_ID` | `utama` | Label diagnostik yang dikirim lewat header `X-Simpatik-Server` dan field `serverId` pada `GET /api/v1/info`. |
| `TRUST_PROXY` | `1` | Jumlah hop reverse proxy tepercaya (Caddy, Nginx, atau Cloudflare Tunnel). Penting agar `req.ip` dan `req.secure` akurat. |
| `COOKIE_SECURE` | `auto` | Flag `Secure` pada cookie sesi web: `auto` (otomatis aktif pada HTTPS, nonaktif pada HTTP lokal/LAN), `true` (wajib HTTPS), atau `false` (hanya dev lokal). |
| `LEMBAR_RAHASIA` | *(kosong)* | **Wajib diisi untuk produksi.** Kunci HMAC minimal 32 karakter untuk tautan Lembar Hasil publik orang tua. |
| `PELATIHAN_AKTIF` | `1` | `1` mengaktifkan Mode Pelatihan (isolasi skema PostgreSQL terpisah `latihan_<uuid>`), `0` menonaktifkan. |

### 3.3 Database PostgreSQL

| Variabel | Bawaan | Keterangan |
|---|---|---|
| `POSTGRES_USER` | `posyandu` | Nama pengguna PostgreSQL container `db`. |
| `POSTGRES_PASSWORD` | `posyandu_ganti_ini` | **Wajib diganti.** Kata sandi PostgreSQL container `db`. |
| `POSTGRES_DB` | `simpatik` | Nama database PostgreSQL container `db`. |
| `DB_POOL_MAX` | `10` | Jumlah maksimum koneksi pool `pg` per proses API. |
| `DATABASE_URL` | *(otomatis ke `db`)* | Kosongkan bila memakai container `db` bawaan. Isi DSN lengkap bila memakai database eksternal (lihat bagian 6). |
| `AUTO_MIGRATE` | `true` | Jalankan migrasi otomatis saat container `app` start. |
| `AUTO_SEED_LMS` | `true` | Pastikan 906 baris standar WHO LMS terisi otomatis saat start. |

### 3.4 Bootstrap Awal Posyandu & Akun Admin

Proses bootstrap di `server/db/bootstrap-awal.ts` bersifat **idempoten**: bila Posyandu, RT, atau username admin sudah ada, data lama dan kata sandi **tidak akan ditimpa**.

| Variabel | Bawaan | Keterangan |
|---|---|---|
| `BOOTSTRAP_POSYANDU_SLUG` | `posyandu-tulip` | Slug unik Posyandu pertama. |
| `BOOTSTRAP_POSYANDU_NAMA` | `Posyandu Tulip` | Nama tampil Posyandu. |
| `BOOTSTRAP_POSYANDU_RW` | `18` | Nomor RW. |
| `BOOTSTRAP_POSYANDU_KELURAHAN` | `Citeureup` | Nama kelurahan. |
| `BOOTSTRAP_RT_LIST` | `01,02,03,04,05,06,07` | Daftar nomor RT dipisah koma. |
| `BOOTSTRAP_ADMIN_NAMA` | `Administrator SIMPATIK` | Nama lengkap admin pertama. |
| `BOOTSTRAP_ADMIN_USERNAME` | *(kosong)* | Isi untuk membuat admin pertama otomatis. Kosongkan untuk melewati. |
| `BOOTSTRAP_ADMIN_PASSWORD` | *(kosong)* | Sandi awal admin pertama (tidak pernah dicetak ke log). |
| `BOOTSTRAP_ADMIN_SUPER` | `true` | `true` = superadmin global (bisa kelola semua Posyandu, pelatihan, dan rilis APK). |
| `BOOTSTRAP_ADMIN_BIND_POSYANDU` | `false` | `true` bila admin pertama juga perlu diikat langsung ke keanggotaan Posyandu awal. |

### 3.5 Profil Opsional HTTPS & Tunnel

| Variabel | Bawaan | Keterangan |
|---|---|---|
| `PUBLIC_DOMAIN` | `simpatik.contoh.ac.id` | Nama domain untuk sertifikat Let's Encrypt otomatis pada `--profile caddy`. |
| `CLOUDFLARE_TUNNEL_TOKEN` | *(kosong)* | Token Named Tunnel dari dashboard Cloudflare Zero Trust untuk `--profile tunnel`. |

---

## 4. Empat Topologi Deployment

### Topologi A — Langsung / Jaringan Lokal (HTTP)

Cocok untuk uji coba cepat, demo kampus, atau jaringan LAN tertutup.

```bash
docker compose up -d --build
```

- Web Portal: `http://<ip-server>:4321`
- REST API: `http://<ip-server>:4321/api/v1`
- `COOKIE_SECURE=auto` memastikan cookie login tetap berfungsi pada HTTP lokal.

### Topologi B — Domain Publik dengan HTTPS Otomatis (Caddy)

Cocok untuk VPS atau server kampus dengan IP publik.

1. Arahkan DNS `A`/`AAAA` domain ke IP server.
2. Atur di `.env`:
   ```env
   APP_BIND_HOST=127.0.0.1
   PUBLIC_DOMAIN=simpatik.kampus.ac.id
   PUBLIC_BASE_URL=https://simpatik.kampus.ac.id
   TRUST_PROXY=1
   COOKIE_SECURE=auto
   ```
3. Jalankan:
   ```bash
   docker compose --profile caddy up -d --build
   ```

Caddy (`docker/Caddyfile`) otomatis mengurus penerbitan serta perpanjangan sertifikat TLS Let's Encrypt, kompresi `zstd`/`gzip`, header keamanan, dan meneruskan trafik ke `app:4321`.

#### Alternatif: Bila Server Kampus Sudah Memakai Nginx

Biarkan profil `caddy` nonaktif, atur `APP_BIND_HOST=127.0.0.1`, lalu tambahkan blok Nginx berikut:

```nginx
server {
    listen 443 ssl http2;
    server_name simpatik.kampus.ac.id;

    # ssl_certificate / ssl_certificate_key dari Certbot atau kampus
    client_max_body_size 6m;

    location / {
        proxy_pass http://127.0.0.1:4321;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

### Topologi C — Cloudflare Named Tunnel (Tanpa Buka Port)

Cocok untuk server di belakang NAT kampus atau jaringan tanpa IP publik.

1. Buat **Named Tunnel** di dashboard Cloudflare Zero Trust dan arahkan hostname publik ke layanan HTTP `http://app:4321`.
2. Atur di `.env`:
   ```env
   APP_BIND_HOST=127.0.0.1
   PUBLIC_BASE_URL=https://simpatik.kampus.ac.id
   CLOUDFLARE_TUNNEL_TOKEN=<token-dari-cloudflare>
   TRUST_PROXY=1
   COOKIE_SECURE=auto
   ```
3. Jalankan:
   ```bash
   docker compose --profile tunnel up -d --build
   ```

### Topologi D — Server Bersama dengan Reverse Proxy atau Tunnel di Host

Cocok untuk server yang menjalankan banyak aplikasi dan sudah memiliki tunnel sendiri. Biarkan profil `caddy` dan `tunnel` nonaktif.

1. Atur di `.env`:
   ```env
   APP_BIND_HOST=127.0.0.1
   APP_PORT=8170
   PUBLIC_BASE_URL=https://simpatik.kampus.ac.id
   ```
2. Jalankan `docker compose -p simpatik-prod up -d --build`, lalu arahkan proxy atau tunnel host ke `http://localhost:8170`.
3. Bila muncul galat `all predefined address pools have been fully subnetted`, isi `DOCKER_SUBNET` dengan blok yang belum dipakai (mis. `10.213.70.0/28`) dan sertakan override subnet:
   ```bash
   docker compose -p simpatik-prod -f docker-compose.yml -f docker-compose.subnet.yml up -d --build
   ```

### Demo Statis (Data Anonim, Tanpa Database)

```bash
docker compose -p simpatik-demo -f docker-compose.demo.yml up -d --build
```

Demo tersedia di `http://127.0.0.1:8171` (ubah lewat `DEMO_PORT`) dan tidak terhubung ke data produksi.

---

## 5. Checklist Mengganti Domain / Base Link REST API

Karena REST API dirancang *auto-aware*, perpindahan domain sangat sederhana:

1. **Web Portal (0 perubahan kode):** seluruh pemanggilan API di frontend memakai path relatif (`/api/...`, `/api/v1/...`), sehingga langsung mengikuti domain yang sedang dibuka.
2. **Server API:** perbarui `PUBLIC_BASE_URL` (dan `PUBLIC_DOMAIN` bila memakai Caddy) pada `.env`, lalu terapkan ulang:
   ```bash
   docker compose up -d app
   # Jika memakai Caddy:
   docker compose --profile caddy up -d
   ```
   Verifikasi hasil deteksi base URL:
   ```bash
   curl https://<domain-baru>/api/v1/info
   curl https://<domain-baru>/api/v1/aplikasi/server
   ```
   *(Catatan: bila sebelumnya mengisi `VITE_ALAMAT_PUBLIK`, kosongkan atau perbarui lalu jalankan `docker compose build app`.)*
3. **Aplikasi Android:** arahkan URL server utama di pengaturan aplikasi / `server.properties` ke `https://<domain-baru>/api/v1` (atau gunakan `SERVER_PUBLIK` agar daftar failover otomatis diperbarui).

---

## 6. Menggunakan Database Eksternal (Supabase / PostgreSQL Terpisah)

Jika server menggunakan PostgreSQL terkelola (seperti Supabase atau server DB kampus), gunakan file override [`docker-compose.external-db.yml`](../docker-compose.external-db.yml):

1. Kosongkan atau abaikan `POSTGRES_*`, lalu isi `DATABASE_URL` di `.env`:
   ```env
   DATABASE_URL=postgresql://user:password@host-db:5432/nama_db?sslmode=require
   ```
   Untuk Supabase, gunakan port transaction pooler (`6543`) atau direct sesuai kebutuhan migrasi.
2. Jalankan dengan dua file compose:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.external-db.yml up -d --build
   ```
   *(Tambahkan `--profile caddy` atau `--profile tunnel` bila diperlukan.)*

> **Peringatan database live:** Jika mengarah ke database produksi yang sudah berisi data, pastikan Anda sudah membuat cadangan terlebih dahulu. Set `AUTO_MIGRATE=false` jika migrasi dikelola terpisah oleh DBA.

---

## 7. Backup & Restore Database

### Backup (dari container `db` bawaan)

```bash
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > simpatik_backup_$(date +%Y%m%d_%H%M%S).dump
```

### Restore

```bash
cat simpatik_backup_YYYYMMDD_HHMMSS.dump | docker compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists'
```

### Mengunggah Berkas Rilis APK (OTA)

Container `app` menyimpan manifest dan berkas APK di volume persisten `simpatik_apk_rilis` (`/data/rilis-apk`). Untuk menerbitkan rilis baru:

1. Salin berkas APK ke volume:
   ```bash
   docker cp simpatik-v1.x.y.apk $(docker compose ps -q app):/data/rilis-apk/
   ```
2. Daftarkan rilis lewat endpoint `POST /api/v1/aplikasi/rilis` menggunakan akun superadmin.

---

## 8. Pemecahan Masalah Umum

| Gejala | Kemungkinan Penyebab & Solusi |
|---|---|
| Login web berhasil tetapi langsung keluar / sesi hilang | Akses dilakukan lewat HTTP sementara `COOKIE_SECURE=true`. Gunakan `COOKIE_SECURE=auto`. |
| Semua pengguna terkena batas login (`429`) bersamaan | `TRUST_PROXY` tidak sesuai jumlah proxy di depan container sehingga semua request terbaca satu IP. Pastikan `TRUST_PROXY=1`. |
| Tautan Lembar Hasil WhatsApp gagal dibuat (`500`/`503`) | `LEMBAR_RAHASIA` belum diisi atau kurang dari 32 karakter acak. Buat ulang, isi di `.env`, lalu restart container `app`. |
| `docker compose up` gagal karena porta `4321` sudah dipakai | Ubah `APP_PORT` di `.env` (misal `4322`) atau hentikan proses lain yang memakai porta `4321`. |
| Bootstrap admin tidak menimpa sandi lama | Perilaku ini disengaja demi keamanan (idempoten). Untuk reset sandi akun yang sudah ada, gunakan menu **Pengaturan → Akun** atau perintah `npm --prefix server run pengguna:sandi`. |
| Error `permission denied` pada `entrypoint.sh` di Windows | Pastikan line ending `docker/*.sh` tetap `LF` (sudah dijaga oleh `.gitattributes`). |
| Daftar server Android kosong di `GET /api/v1/aplikasi/server` | Isi `PUBLIC_BASE_URL` dengan origin `https://...` atau pastikan header `X-Forwarded-Proto: https` diteruskan oleh reverse proxy. |

---

## 9. Pembaruan Versi Aplikasi

```bash
git pull origin main
docker compose up -d --build
```

Data database (`simpatik_pgdata`) dan berkas APK (`simpatik_apk_rilis`) tetap aman karena tersimpan di Docker named volume. Jangan pernah menambahkan flag `-v` pada `docker compose down` di server produksi karena akan menghapus volume database!
