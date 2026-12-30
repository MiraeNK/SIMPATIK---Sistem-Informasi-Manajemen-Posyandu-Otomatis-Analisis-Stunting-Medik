# DOKUMEN SPESIFIKASI KONTRAK REST API
## SIMPATIK POSYANDU (Sistem Informasi Posyandu Terintegrasi dan Antropometri Digital)
**Program KKN Tematik 2026 — Posyandu Tulip RW 18, Kelurahan Citeureup**
*Versi Dokumen: 3.0 · Tanggal: 30 Desember 2026 · Klasifikasi: Spesifikasi Teknis Terbuka*

---

## DAFTAR ISI
1. [BAB 1: Arsitektur Komunikasi, Domain & Auto-Discovery](#bab-1-arsitektur-komunikasi-domain--auto-discovery)
2. [BAB 2: Jalur Autentikasi, Sesi & Penjaga Akses (Middleware)](#bab-2-jalur-autentikasi-sesi--penjaga-akses-middleware)
3. [BAB 3: Katalog Lengkap REST API per Domain](#bab-3-katalog-lengkap-rest-api-per-domain)
   - [3.1 Autentikasi & Sesi Pengguna](#31-autentikasi--sesi-pengguna)
   - [3.2 Kesehatan Server, Discovery & Pembaruan APK (OTA)](#32-kesehatan-server-discovery--pembaruan-apk-ota)
   - [3.3 Dokumen SOP Petugas](#33-dokumen-sop-petugas)
   - [3.4 Telemetri Perangkat & Konteks Cluster Mesh](#34-telemetri-perangkat--konteks-cluster-mesh)
   - [3.5 Master Data Balita, Pengukuran & Sinkronisasi](#35-master-data-balita-pengukuran--sinkronisasi)
   - [3.6 Pendampingan Buku KIA 2024](#36-pendampingan-buku-kia-2024)
   - [3.7 Konfirmasi WhatsApp & Keikutsertaan Laporan Usia ≥ 5 Tahun](#37-konfirmasi-whatsapp--keikutsertaan-laporan-usia--5-tahun)
   - [3.8 Antrean & Pemeriksaan KMS Real-Time](#38-antrean--pemeriksaan-kms-real-time)
   - [3.9 Lembar Hasil Digital Orang Tua](#39-lembar-hasil-digital-orang-tua)
   - [3.10 Sasaran Layanan & Impor Excel Puskesmas](#310-sasaran-layanan--impor-excel-puskesmas)
   - [3.11 Laporan SKDN, Tumbuh Kembang, Rekap Meja KMS & Ekspor Excel](#311-laporan-skdn-tumbuh-kembang-rekap-meja-kms--ekspor-excel)
   - [3.12 Dasbor Eksekutif, Periode & Jadwal Hari-H](#312-dasbor-eksekutif-periode--jadwal-hari-h)
   - [3.13 Manajemen Pengguna & Hak Akses](#313-manajemen-pengguna--hak-akses)
   - [3.14 Mesin Sesi Pelatihan (Sandbox Isolation)](#314-mesin-sesi-pelatihan-sandbox-isolation)
4. [BAB 4: Matriks Pemetaan Pemanggil (Request Origin Mapping)](#bab-4-matriks-pemetaan-pemanggil-request-origin-mapping)
5. [BAB 5: Konfigurasi Jaringan, Docker & Alur Permintaan (Request Pipeline)](#bab-5-konfigurasi-jaringan-docker--alur-permintaan-request-pipeline)

---

## BAB 1: ARSITEKTUR KOMUNIKASI, DOMAIN & AUTO-DISCOVERY

### 1.1 Konfigurasi Domain & Base URL (Seamless)
SIMPATIK tidak mengunci (*hardcode*) alamat domain di dalam kode sumber agar mudah dipindahkan ke domain baru saat integrasi server:

- **Web Portal (`client/`)** selalu memanggil API dengan path relatif (`/api/...`, `/api/v1/...`), sehingga langsung bekerja di domain atau IP mana pun.
- **Server API (`server/src/config.ts`)** membaca variabel lingkungan berikut:
  - `PUBLIC_BASE_URL` (opsional): origin publik kanonik tanpa path/slash akhir, mis. `https://simpatik.kampus.ac.id`.
  - `SERVER_PUBLIK` (opsional): daftar URL failover HTTPS `/api/v1` dipisah koma untuk aplikasi Android (maks. 10). Bila kosong dan `PUBLIC_BASE_URL` sudah HTTPS, server otomatis menurunkan `["${PUBLIC_BASE_URL}/api/v1"]`.
  - `CORS_ALLOWED_ORIGINS` (opsional): daftar origin tambahan dipisah koma untuk CORS `/api/v1`. Origin `null` (WebView lokal Android) selalu diizinkan.
  - `COOKIE_SECURE` (`auto` | `true` | `false`, bawaan `auto` di Docker): otomatis menyalakan flag `Secure` pada HTTPS dan menonaktifkannya pada HTTP lokal/LAN.
  - `TRUST_PROXY` (bawaan `1` di Docker): wajib sesuai jumlah reverse proxy agar `req.ip` dan `req.secure` akurat.
- **Endpoint Discovery Publik:** `GET /api/v1/info` mengembalikan `baseUrl`, `apiBaseUrl`, `authBaseUrl`, `mode`, `serverFailover`, serta peta seluruh endpoint aktif. Bila `PUBLIC_BASE_URL` kosong, server mendeteksi otomatis dari header `Host` dan `X-Forwarded-Proto`.

### 1.2 Format Data & Protokol
Seluruh pertukaran data pada REST API SIMPATIK menggunakan JSON (`application/json`) dengan pengkodean `UTF-8`, kecuali unduhan berkas Excel (`.xlsx`), PDF SOP, dan APK Android.

- **Base Paths:**
  - `/api`: Rute autentikasi portal web (cookie sesi) dan manajemen pengguna.
  - `/api/sop`: Dokumen PDF SOP petugas sesuai peran.
  - `/api/v1`: Rute berversi untuk Web Portal dan aplikasi Android.
- **Batas Payload JSON (`server/src/http/app.ts`):**
  - `4mb` khusus untuk `POST /api/v1/sasaran/pratinjau` dan `POST /api/v1/sasaran/impor` (berkas Excel Base64; parser menegakkan batas berkas asli 3 MB).
  - `512kb` untuk seluruh rute JSON lainnya.
- **Header Diagnostik:** Jika `SERVER_ID` diatur (bawaan `utama`), setiap respons membawa header `X-Simpatik-Server: <SERVER_ID>`.
- **Standar Tanggal & Waktu:**
  - Timestamp memakai ISO 8601 UTC (`YYYY-MM-DDTHH:mm:ss.sssZ`).
  - Tanggal kegiatan memakai `YYYY-MM-DD` (zona operasional Posyandu: `Asia/Jakarta`).
  - Periode Posyandu memakai `YYYY-MM`.

### 1.3 Format Respons Galat Standar
```json
{
  "galat": "Pesan deskripsi kesalahan yang mudah dipahami manusia"
}
```

### 1.4 Kode Status HTTP
| Kode Status | Makna Teknis | Penggunaan dalam Sistem SIMPATIK |
|---|---|---|
| `200 OK` | Permintaan berhasil | Operasi baca (`GET`) atau mutasi sukses (`POST`, `PATCH`, `PUT`). |
| `201 Created` | Sumber daya baru terbentuk | Anak baru, pengukuran, antrean, sasaran, pengguna, rilis APK, atau sesi pelatihan baru. |
| `204 No Content` | Berhasil tanpa body | Keluar sesi (`/api/keluar`, `/api/v1/keluar`) dan preflight CORS `OPTIONS`. |
| `400 Bad Request` | Validasi input gagal | Format parameter, tanggal, periode, NIK, atau payload tidak valid. |
| `401 Unauthorized` | Belum terautentikasi | Cookie sesi kosong atau token Bearer kedaluwarsa/salah. |
| `403 Forbidden` | Izin tidak cukup | Peran tidak memiliki hak akses atau aksi khusus superadmin/web ditolak. |
| `404 Not Found` | Sumber daya tidak ditemukan | Rute, anak, periode, antrean, rilis APK, atau lembar tidak ditemukan. |
| `409 Conflict` | Konflik status/data | Meja/antrean bentrok atau kondisi bisnis tidak terpenuhi. |
| `413 Payload Too Large` | Payload melebihi batas | JSON melebihi `512kb` (atau `4mb` khusus impor Excel). |
| `415 Unsupported Media Type` | Content-Type bukan JSON | Permintaan tulis tanpa `application/json` (ditolak `wajibJson`). |
| `429 Too Many Requests` | Batas laju percobaan masuk | Pembatas brute-force aktif (header `Retry-After` dalam detik). |
| `500 Internal Server Error` | Galat server internal | Kesalahan tak terduga (tidak membocorkan SQL/stack trace ke klien). |
| `503 Service Unavailable` | Layanan belum aktif | Fitur pelatihan belum diaktifkan (`PELATIHAN_AKTIF=0`). |

---

## BAB 2: JALUR AUTENTIKASI, SESI & PENJAGA AKSES (MIDDLEWARE)

Sistem memakai skema autentikasi ganda (*Dual-Authentication*) untuk melayani Web Portal dan aplikasi Android:

```text
[ KLIEN WEB BROWSER ]                    [ KLIEN TABLET ANDROID ]
        |                                           |
  POST /api/masuk                             POST /api/v1/masuk
        |                                           |
  (Set-Cookie: sesi=...)                      (Response: { token: "..." })
        |                                           |
  Header: Cookie                              Header: Authorization: Bearer <token>
        \                                           /
         +--------------------+--------------------+
                              |
                      [ sesiMiddleware ]
                              |
               Verifikasi token di tabel `sesi`
                              |
                     req.pengguna terisi
                              |
        +---------------------+---------------------+
        |                     |                     |
  [ wajibMasuk ]      [ wajibBoleh(izin) ]   [ lingkupPelatihan ]
```

### 2.1 Daftar Penjaga Akses (`server/src/http/middleware.ts`)
- `wajibJson`: Memastikan permintaan tulis (`POST`, `PUT`, `PATCH`) bertipe `application/json` (perlindungan dasar CSRF dan parser).
- `sesiMiddleware(authPool)`: Membaca token dari cookie `sesi` atau header `Authorization: Bearer <token>` dan memuat `req.pengguna`.
- `wajibMasuk`: Menolak `401` bila `req.pengguna` kosong.
- `wajibBoleh(izin | izin[])`: Menegakkan izin RBAC sesuai matriks peran (`lihat-anak`, `ubah-anak`, `daftar-anak-lapangan`, `catat-pengukuran-lapangan`, `ubah-pengukuran`, `lihat-kms`, `konfirmasi-kms`, `catat-survei-kia`, `lihat-dashboard`, `lihat-rekap`, `unduh-rekap`, `jalankan-impor`, `selesaikan-sesi-lapangan`, `hapus-data`, `kelola-akun`).
- `wajibLihatDataWeb`: Penjaga tambahan untuk rute baca data anak/beranda dari jalur web (cookie).
- `tolakKaderWeb`: Menolak aksi mutasi atau rekap tertentu jika dipanggil oleh akun berperan `kader` melalui web portal.
- `khususAdmin`: Penjaga khusus manajemen pengguna (`/api/pengguna`) untuk admin Posyandu & superadmin.
- `lingkupPelatihan(authPool)`: Mengarahkan query operasional ke skema isolasi `latihan_<uuid>` bila sesi pelatihan aktif.

---

## BAB 3: KATALOG LENGKAP REST API PER DOMAIN

---

### 3.1 Autentikasi & Sesi Pengguna

| Metode | Path | Guard | Fungsi |
|---|---|---|---|
| `POST` | `/api/masuk` | Publik | Login Web Portal; memasang cookie `sesi` (`HttpOnly`, `SameSite=Lax`, `Secure` sesuai `COOKIE_SECURE`) dan cookie `perangkat` (180 hari). |
| `POST` | `/api/v1/masuk` | Publik | Login aplikasi Android; mengembalikan `{ token, kedaluwarsa, pengguna }`. |
| `POST` | `/api/keluar` | Publik (idempoten) | Logout Web Portal; menghapus sesi di DB dan membersihkan cookie (`204`). |
| `POST` | `/api/v1/keluar` | `wajibMasuk` | Logout aplikasi Android; mencabut token Bearer (`204`). |
| `GET` | `/api/saya` | `wajibMasuk` | Mengembalikan profil pengguna aktif untuk bootstrap Web Portal. |

**Contoh body login (`POST /api/masuk` dan `POST /api/v1/masuk`):**
```json
{
  "username": "admin",
  "kataSandi": "KataSandiKuat!2026"
}
```

**Pembatas percobaan masuk (`server/src/http/batas-masuk.ts`):**
- Dihitung per nama pengguna di tabel `percobaan_masuk` (migrasi `039`) sehingga tahan restart.
- 15 kali salah tanpa jeda; selanjutnya jeda bertahap 30 detik, 1, 2, 4, 8, hingga maks. 15 menit.
- Satu IP yang salah 30 kali dalam 15 menit dari perangkat belum dikenal ditahan 15 menit.
- Respons `429` menyertakan header `Retry-After` (detik) serta body `{ galat, tungguDetik, jaringan? }`.

---

### 3.2 Kesehatan Server, Discovery & Pembaruan APK (OTA)

Dipasang **sebelum** `lingkupPelatihan` dan tidak bergantung pada sesi pelatihan.

#### `GET /api/v1/kesehatan`
- **Guard:** Publik.
- **Fungsi:** Memeriksa konektivitas API → PostgreSQL (`SELECT 1`). Tidak membocorkan DSN atau rahasia.
- **Respons `200 OK`:**
  ```json
  {
    "status": "siap",
    "database": "terhubung",
    "waktuServer": "2026-12-30T03:00:00.000Z"
  }
  ```

#### `GET /api/v1/info` *(Baru — Auto-Discovery)*
- **Guard:** Publik (`Cache-Control: no-store`).
- **Fungsi:** Menyediakan informasi terstruktur agar domain baru, integrator, dosen, atau aplikasi klien langsung mengetahui base URL aktif dan seluruh rute utama tanpa menebak.
- **Respons `200 OK`:**
  ```json
  {
    "aplikasi": "SIMPATIK Posyandu",
    "versiApi": "v1",
    "serverId": "utama",
    "baseUrl": "https://simpatik.kampus.ac.id",
    "apiBaseUrl": "https://simpatik.kampus.ac.id/api/v1",
    "authBaseUrl": "https://simpatik.kampus.ac.id/api",
    "mode": {
      "produksi": true,
      "pelatihanAktif": true
    },
    "serverFailover": ["https://simpatik.kampus.ac.id/api/v1"],
    "endpoints": {
      "kesehatan": "/api/v1/kesehatan",
      "info": "/api/v1/info",
      "masukWeb": "/api/masuk",
      "masukAplikasi": "/api/v1/masuk",
      "keluarWeb": "/api/keluar",
      "keluarAplikasi": "/api/v1/keluar",
      "sesiAktif": "/api/saya",
      "pengguna": "/api/pengguna",
      "sop": "/api/sop",
      "aplikasiServer": "/api/v1/aplikasi/server",
      "aplikasiVersi": "/api/v1/aplikasi/versi",
      "perangkatTerhubung": "/api/v1/perangkat-terhubung",
      "heartbeat": "/api/v1/heartbeat",
      "clusterContext": "/api/v1/cluster-context",
      "sinkronisasi": "/api/v1/sinkronisasi",
      "anak": "/api/v1/anak",
      "pengukuran": "/api/v1/pengukuran",
      "antrean": "/api/v1/antrean",
      "antreanKms": "/api/v1/antrean-kms",
      "panggilanKms": "/api/v1/panggilan-kms",
      "sasaran": "/api/v1/sasaran",
      "laporan": "/api/v1/laporan",
      "laporanMejaKms": "/api/v1/laporan/meja-kms",
      "laporanTumbuhKembang": "/api/v1/laporan/tumbuh-kembang",
      "laporanUnduh": "/api/v1/laporan/unduh",
      "laporanF1Unduh": "/api/v1/laporan/f1/unduh",
      "laporanSasaranUnduh": "/api/v1/laporan/sasaran/unduh",
      "beranda": "/api/v1/beranda",
      "periode": "/api/v1/periode",
      "lembar": "/api/v1/lembar",
      "konfirmasiWhatsapp": "/api/v1/konfirmasi-whatsapp",
      "ikutLaporan": "/api/v1/ikut-laporan",
      "pelatihanStatus": "/api/v1/pelatihan/status",
      "pelatihan": "/api/v1/pelatihan"
    }
  }
  ```

#### Endpoint Pembaruan APK (OTA)
Folder rilis ditentukan oleh `RILIS_APK_DIR` (di Docker: `/data/rilis-apk`, volume `simpatik_apk_rilis`).

| Metode | Path | Guard | Fungsi |
|---|---|---|---|
| `GET` | `/api/v1/aplikasi/server` | Publik | Mengembalikan `{ server: string[] }` daftar HTTPS `/api/v1` (diturunkan otomatis dari `PUBLIC_BASE_URL`, `SERVER_PUBLIK`, atau fallback header `Host` jika request HTTPS). |
| `GET` | `/api/v1/aplikasi/versi` | Publik | Mengembalikan metadata manifest APK aktif (`versionCode`, `versionName`, `minVersionCode`, `ukuran`, `sha256`, `catatan`, `diterbitkan`, `unduh`). `404` bila belum ada rilis. |
| `GET` | `/api/v1/aplikasi/unduh/:berkas` | Publik | Mengunduh berkas APK aktif (`application/vnd.android.package-archive`, header `X-Simpatik-Sha256`). Hanya mengizinkan nama berkas yang sesuai manifest aktif. |
| `POST` | `/api/v1/aplikasi/rilis` | `wajibMasuk` + `superAdmin` | Menerbitkan manifest rilis baru dari berkas APK yang sudah ditaruh di `RILIS_APK_DIR` (`{ versionCode, versionName, minVersionCode?, berkas, catatan? }`). |

---

### 3.3 Dokumen SOP Petugas

Header respons selalu `Cache-Control: private, no-store`.

| Metode | Path | Guard | Fungsi |
|---|---|---|---|
| `GET` | `/api/sop` | `wajibMasuk` | Daftar dokumen SOP PDF yang boleh diakses peran pengguna aktif (`kader-pendaftaran`, `kader-pencatatan`, `kms`, `admin`). |
| `GET` | `/api/sop/:id` | `wajibMasuk` + cek peran SOP | Mengirim berkas PDF secara `inline`. `403` bila peran tidak berhak, `404` bila ID tidak ada. |

---

### 3.4 Telemetri Perangkat & Konteks Cluster Mesh

| Metode | Path | Guard | Fungsi |
|---|---|---|---|
| `POST` | `/api/v1/heartbeat` | `wajibMasuk` | Laporan status perangkat (Android/Web): `{ perangkatId, tipe, baterai?, tertahan?, versi? }`. |
| `GET` | `/api/v1/perangkat-terhubung` | `wajibBoleh('lihat-anak')` | Daftar perangkat aktif dalam 5 menit terakhir di Posyandu pengguna. |
| `GET` | `/api/v1/cluster-context` | `wajibMasuk` | Konteks cluster Posyandu (`workspaceId`, `posyanduId`, `namaPosyandu`, `rw`, `clusterKey`, `keyVersion`) untuk sinkronisasi P2P LAN antar-tablet. |

---

### 3.5 Master Data Balita, Pengukuran & Sinkronisasi

| Metode | Path | Guard | Query / Body Utama | Fungsi |
|---|---|---|---|---|
| `GET` | `/api/v1/anak` | `wajibBoleh('lihat-anak')`, `wajibLihatDataWeb` | `periode?`, `cari?`, `halaman?`, `ukuran?` | Daftar balita beserta status gizi terakhir dan indikator perhatian. |
| `POST` | `/api/v1/anak` | `wajibBoleh('daftar-anak-lapangan')` | `{ nama, nik, tglLahir, jk, rt, namaOrtu, ... }` | Mendaftarkan balita baru (`201`). |
| `GET` | `/api/v1/anak/:id` | `wajibBoleh('lihat-anak')`, `wajibLihatDataWeb` | `periode?` | Detail profil anak, riwayat ukur, serta `wilayahRt`. |
| `PATCH` | `/api/v1/anak/:id` | `wajibBoleh('ubah-anak')`, `tolakKaderWeb` | Partial profil anak | Memperbarui data demografi balita. |
| `GET` | `/api/v1/anak/:id/pengukuran` | `wajibBoleh('lihat-kms')`, `wajibLihatDataWeb` | — | Riwayat pengukuran lengkap anak beserta perhitungan antropometri. |
| `POST` | `/api/v1/pengukuran` | `wajibBoleh('catat-pengukuran-lapangan')` | `{ anakId, periodeId, tanggalUkur, bbKg, tinggiCm, caraUkur, lilaCm?, likaCm?, asiEksklusif?, statusKehadiran?, catatan_khusus? }` | Menyimpan penimbangan, menghitung Z-score WHO LMS 2006 (BB/U, TB/U, BB/TB, IMT/U) dan status N/T/O/B (`201`). |
| `GET` | `/api/v1/sinkronisasi` | `wajibBoleh('lihat-anak')` | — | Paket sinkronisasi master anak, standar LMS WHO, dan sasaran untuk cache offline Android (di-cache 60 detik di luar mode pelatihan; di-reset otomatis saat mutasi). |

---

### 3.6 Pendampingan Buku KIA 2024

| Metode | Path | Guard | Query / Body Utama | Fungsi |
|---|---|---|---|---|
| `GET` | `/api/v1/anak/:id/pendampingan-kia` | `wajibBoleh('lihat-anak')` | `periode?` | Mengambil checklist instrumen pendampingan Buku KIA 2024. |
| `POST` | `/api/v1/anak/:id/pendampingan-kia` | `wajibBoleh('catat-survei-kia')` | Objek kuesioner KIA | Menyimpan hasil verifikasi/edukasi Buku KIA. |

---

### 3.7 Konfirmasi WhatsApp & Keikutsertaan Laporan Usia ≥ 5 Tahun

| Metode | Path | Guard | Query / Body Utama | Fungsi |
|---|---|---|---|---|
| `GET` | `/api/v1/konfirmasi-whatsapp` | `wajibBoleh('lihat-anak')`, `wajibLihatDataWeb` | `periode=YYYY-MM` | Mengembalikan `{ anakIds: number[] }` balita yang sudah ditandai terkirim via WhatsApp pada periode tersebut. |
| `POST` | `/api/v1/anak/:id/konfirmasi-whatsapp` | `wajibBoleh(['ubah-anak', 'konfirmasi-kms'])`, `tolakKaderWeb` | `{ periode: "YYYY-MM", terkirim: boolean }` | Menandai/menghapus status konfirmasi kirim WhatsApp (mensyaratkan pengukuran `hadir` pada periode itu). |
| `GET` | `/api/v1/ikut-laporan` | `wajibBoleh('lihat-anak')`, `wajibLihatDataWeb` | `periode=YYYY-MM` | Mengembalikan `{ anakIds: number[] }` anak usia ≥ 60 bulan yang ditetapkan ikut laporan periode tersebut. |
| `POST` | `/api/v1/anak/:id/ikut-laporan` | `wajibBoleh('ubah-anak')`, `tolakKaderWeb` | `{ periode: "YYYY-MM", ikut: boolean }` | Menetapkan/membatalkan keikutsertaan laporan anak usia ≥ 5 tahun (`400` bila `ikut: true` untuk anak < 60 bulan). |

---

### 3.8 Antrean & Pemeriksaan KMS Real-Time

Tanggal layanan default memakai zona `Asia/Jakarta`. Antrean KMS dan pemanggilan meja mendukung pemilihan periode (`?periode=YYYY-MM`) untuk sinkronisasi lintas bulan.

| Metode | Path | Guard | Query / Body Utama | Fungsi |
|---|---|---|---|---|
| `GET` | `/api/v1/antrean/riwayat-catatan/:anakId` | `wajibBoleh('lihat-anak')` | — | Riwayat catatan khusus pencatatan dan catatan KMS lintas kunjungan seorang anak. |
| `GET` | `/api/v1/antrean-kms` | `wajibBoleh('konfirmasi-kms')` | `periode?` (`YYYY-MM`) | Daftar antrean KMS (terukur, sedang di meja, atau selesai), dilengkapi `mejaKms`, `periode`, `tanggal`, dan `prioritasKms`. |
| `GET` | `/api/v1/panggilan-kms` | `wajibBoleh('konfirmasi-kms')` | `periode?`, `lingkup?`, `setelah?` (1–18 digit) | Umpan peristiwa panggilan untuk layar ruang tunggu dan pengumuman suara (`{ panggilan, lingkup }`, `Cache-Control: no-store`). |
| `POST` | `/api/v1/antrean-kms/:id/panggilan` | `wajibBoleh('konfirmasi-kms')` | `{ aksi: "panggil" \| "ulang" \| "tiba" \| "kembalikan", meja: 1..99 }` | Mengelola panggilan peserta ke meja KMS dalam transaksi aman. |
| `GET` | `/api/v1/antrean` | `wajibBoleh('lihat-anak')` | `periodeId` (`YYYY-MM` atau ID), `tanggal` (`YYYY-MM-DD`) | Daftar seluruh antrean hari tersebut (termasuk status check-in, menyusui/ASI, KB, dan `prioritasKms`). |
| `POST` | `/api/v1/antrean` | `wajibBoleh('catat-pengukuran-lapangan')` | `{ periodeId, sasaranId, tanggal, catatan?, masihMenyusui?, asiEksklusif?, ikutKb?, jenisKb? }` | Check-in balita ke antrean (`201`). Nomor urut memakai nomor terkecil yang belum terpakai pada sesi/tanggal itu. |
| `PATCH` | `/api/v1/antrean/:id` | `wajibBoleh('catat-pengukuran-lapangan')` | `{ status, catatan?, urutan? }` | Mengubah status antrean (`waiting`, `called`, `serving`, `kms_review`, `done`, `cancelled`). Status `done` tetap memerlukan izin `konfirmasi-kms`. |
| `POST` | `/api/v1/antrean/:id/konfirmasi-kms` | `wajibBoleh('konfirmasi-kms')` | `{ catatanKms? }` | Mengonfirmasi edukasi KMS selesai dan memindahkan status ke `done`. |
| `POST` | `/api/v1/antrean/panggil-kms-berikutnya` | `wajibBoleh('konfirmasi-kms')` | `{ periodeId, tanggal }` | Memanggil peserta berikutnya berdasarkan prioritas KMS. |
| `POST` | `/api/v1/antrean/:id/panggil-kms` | `wajibBoleh('konfirmasi-kms')` | — | Memanggil antrean KMS tertentu (API lama/tablet). |
| `POST` | `/api/v1/antrean/:id/lepas-kms` | `wajibBoleh('konfirmasi-kms')` | — | Melepas klaim panggilan KMS kembali ke antrean. |
| `POST` | `/api/v1/antrean/konfirmasi-semua-kms` | `wajibBoleh('konfirmasi-kms')` | `{ periodeId, tanggal }` | Konfirmasi massal seluruh antrean `kms_review` yang belum memiliki meja KMS. |

---

### 3.9 Lembar Hasil Digital Orang Tua

| Metode | Path | Guard | Fungsi |
|---|---|---|---|
| `POST` | `/api/v1/lembar` | `wajibBoleh('lihat-kms')` | Membuat token bertanda tangan HMAC (`LEMBAR_RAHASIA`) dan tautan publik untuk dikirim via WhatsApp (`{ anakId, periodeId }`). |
| `GET` | `/api/v1/lembar/:token` | Publik | Menampilkan lembar hasil KMS digital untuk orang tua. Header keamanan: `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`. |

---

### 3.10 Sasaran Layanan & Impor Excel Puskesmas

| Metode | Path | Guard | Body Limit | Fungsi |
|---|---|---|---|---|
| `GET` | `/api/v1/sasaran/periode` | `wajibBoleh('lihat-anak')` | — | Daftar periode sasaran yang tersedia beserta tanggal kegiatan. |
| `GET` | `/api/v1/sasaran` | `wajibBoleh('lihat-anak')` | — | Daftar balita sasaran pada periode tertentu dan status layanannya. |
| `GET` | `/api/v1/sasaran/calon-anak` | `wajibBoleh('lihat-anak')` | — | Mencari balita di master DB yang belum masuk ke sasaran periode aktif. |
| `POST` | `/api/v1/sasaran/manual` | `wajibBoleh('jalankan-impor')` | `512kb` | Menambahkan satu balita secara manual ke sasaran periode aktif. |
| `PATCH` | `/api/v1/sasaran/:id` | `wajibBoleh('jalankan-impor')` | `512kb` | Memperbarui status layanan atau catatan sasaran. |
| `POST` | `/api/v1/sasaran/pratinjau` | `wajibBoleh('jalankan-impor')` | `4mb` | Memindai berkas Excel `.xlsx` Base64 dan menampilkan ringkasan tiap sheet sebelum impor. |
| `POST` | `/api/v1/sasaran/impor` | `wajibBoleh('jalankan-impor')` | `4mb` | Menyimpan hasil impor sheet Excel terpilih ke PostgreSQL. |
| `POST` | `/api/v1/sasaran/tutup-sesi` | `wajibBoleh('selesaikan-sesi-lapangan')` | `512kb` | Menutup sesi Posyandu periode berjalan. |
| `GET` | `/api/v1/sasaran/reset-hari-ini` | `wajibBoleh('hapus-data')` | — | Pratinjau jumlah pengukuran dan antrean hari ini sebelum reset darurat. |
| `POST` | `/api/v1/sasaran/reset-hari-ini` | `wajibBoleh('hapus-data')` | `512kb` | Menghapus pengukuran dan antrean hari ini setelah konfirmasi eksplisit (`konfirmasi: "RESET HARI INI"`). |

---

### 3.11 Laporan SKDN, Tumbuh Kembang, Rekap Meja KMS & Ekspor Excel

| Metode | Path | Guard | Query | Output |
|---|---|---|---|---|
| `GET` | `/api/v1/laporan` | `wajibBoleh('lihat-rekap')`, `tolakKaderWeb` | `periode=YYYY-MM` | JSON rekap SKDN, cakupan D/S, dan sebaran status gizi per RT. |
| `GET` | `/api/v1/laporan/tumbuh-kembang` | `wajibBoleh('lihat-rekap')`, `tolakKaderWeb` | `periode=YYYY-MM` | JSON rekap tumbuh kembang balita periode terpilih. |
| `GET` | `/api/v1/laporan/meja-kms` | `wajibBoleh(['lihat-rekap', 'konfirmasi-kms'])`, `tolakKaderWeb` | `periode=YYYY-MM`, `tanggal?=YYYY-MM-DD` | JSON rekap balita per meja KMS (satu-satunya laporan yang terbuka untuk peran `kms`). |
| `GET` | `/api/v1/laporan/unduh` | `wajibBoleh('unduh-rekap')` | `periode=YYYY-MM` | Excel `laporan-posyandu-YYYY-MM.xlsx` (termasuk rekap menyusui). |
| `GET` | `/api/v1/laporan/f1/unduh` | `wajibBoleh('unduh-rekap')` | `periode=YYYY-MM` | Excel resmi Format F1 Gizi Puskesmas (`laporan-f1-YYYY-MM.xlsx`). |
| `GET` | `/api/v1/laporan/sasaran/unduh` | `wajibBoleh('unduh-rekap')` | `periode=YYYY-MM` | Excel Data Sasaran Puskesmas terisi tanggal ukur, BB, TB, LILA, LIKA, dan NTOB (`data-sasaran-YYYY-MM.xlsx`). |

---

### 3.12 Dasbor Eksekutif, Periode & Jadwal Hari-H

| Metode | Path | Guard | Query / Body | Fungsi |
|---|---|---|---|---|
| `GET` | `/api/v1/periode` | `wajibBoleh('lihat-dashboard')` | — | Daftar periode untuk pemilih dasbor. |
| `GET` | `/api/v1/beranda` | `wajibBoleh('lihat-dashboard')`, `wajibLihatDataWeb` | `periode=YYYY-MM`, `rt?` | Metrik utama D/S, N/D, tren gizi, dan ringkasan peringatan dini. |
| `PUT` | `/api/v1/beranda/hari-h` | `wajibBoleh('ubah-pengukuran')` | `{ periodeId, tanggalKegiatan }` | Mengubah tanggal pelaksanaan Hari-H Posyandu untuk periode terkait. |

---

### 3.13 Manajemen Pengguna & Hak Akses

Dilindungi penjaga `khususAdmin` (Admin Posyandu hanya untuk Posyandunya; Superadmin lintas Posyandu).

| Metode | Path | Guard | Fungsi |
|---|---|---|---|
| `GET` | `/api/pengguna` | `khususAdmin` | Daftar akun pengguna dan daftar RT wilayah binaan. |
| `POST` | `/api/pengguna` | `khususAdmin` | Membuat akun baru (hash `scrypt`, validasi panjang & kekuatan sandi). |
| `PATCH` | `/api/pengguna/:id` | `khususAdmin` | Memperbarui profil, peran, RT, status aktif, atau kata sandi (dilindungi aturan *Last Admin Standing*; ubah sandi otomatis mencabut sesi lama). |

---

### 3.14 Mesin Sesi Pelatihan (Sandbox Isolation)

Aktif bila `PELATIHAN_AKTIF=1`. Menggunakan isolasi skema PostgreSQL `latihan_<uuid>` agar data pelatihan tidak pernah menyentuh skema `public`.

| Metode | Path | Guard | Fungsi |
|---|---|---|---|
| `GET` | `/api/v1/pelatihan/status` | Publik / sesi | Status mode pelatihan saat ini (aktif atau riil) beserta ringkasan sesi. |
| `GET` | `/api/v1/pelatihan` | Superadmin | Daftar periode sumber yang dapat diduplikasi ke sandbox. |
| `POST` | `/api/v1/pelatihan/mulai` | Superadmin | Membuat skema isolasi `latihan_<uuid>` dan menduplikasi sasaran dengan identitas tersamar (`201`). |
| `POST` | `/api/v1/pelatihan/akhiri` | Superadmin | Menghapus skema latihan (`DROP SCHEMA CASCADE`) dan mengembalikan layanan ke skema `public`. |

---

## BAB 4: MATRIKS PEMETAAN PEMANGGIL (REQUEST ORIGIN MAPPING)

| HTTP Method & Endpoint | Pemanggil di Web Portal (`client/src/`) | Pemanggil Android | Pemicu |
|---|---|---|---|
| `POST /api/masuk` | `lib/sesi.ts` (`pages/auth/login.tsx`) | — | Submit form login web |
| `POST /api/v1/masuk` | — | Ya | Submit form login APK |
| `POST /api/keluar` | `lib/sesi.ts` (`app-shell.tsx`) | — | Tombol keluar sidebar |
| `POST /api/v1/keluar` | — | Ya | Tombol keluar APK |
| `GET /api/saya` | `lib/sesi.ts` | — | Bootstrap aplikasi web |
| `GET /api/v1/kesehatan` | — | Ya | Uji koneksi sebelum login |
| `GET /api/v1/info` | — | Integrator / opsional | Discovery base URL & endpoint |
| `GET /api/v1/aplikasi/server` | — | Ya | Pembaruan daftar server failover |
| `GET /api/v1/aplikasi/versi` | — | Ya | Cek pembaruan APK OTA |
| `GET /api/v1/aplikasi/unduh/:berkas` | — | Ya | Unduh APK OTA |
| `GET /api/sop`, `GET /api/sop/:id` | `pages/bantuan.tsx`, `components/tautan-sop.tsx` | Ya | Buka dokumen SOP PDF |
| `POST /api/v1/heartbeat` | `lib/perangkat.ts` | Ya | Heartbeat berkala |
| `GET /api/v1/perangkat-terhubung` | `components/status-tablet.tsx` | — | Polling 15 detik |
| `GET /api/v1/cluster-context` | — | Ya | Inisialisasi mesh P2P LAN |
| `GET /api/v1/sinkronisasi` | — | Ya | Sinkronisasi cache offline |
| `GET /api/v1/anak`, `GET /api/v1/anak/:id` | `lib/anak.ts` | Ya | Daftar & detail balita |
| `POST /api/v1/anak`, `PATCH /api/v1/anak/:id` | `lib/anak.ts` | Ya | Daftar & koreksi profil anak |
| `GET /api/v1/anak/:id/pengukuran` | `lib/anak.ts` | Ya | Riwayat ukur & kurva |
| `POST /api/v1/pengukuran` | — | Ya | Simpan hasil timbang |
| `GET/POST /api/v1/anak/:id/pendampingan-kia` | `lib/pendampingan-kia.ts` | — | Dialog Pendampingan KIA |
| `GET /api/v1/konfirmasi-whatsapp`, `POST /api/v1/anak/:id/konfirmasi-whatsapp` | `layar.tsx` | — | Tanda kirim WA |
| `GET /api/v1/ikut-laporan`, `POST /api/v1/anak/:id/ikut-laporan` | `layar.tsx` | — | Opsi laporan anak ≥ 5 tahun |
| `GET /api/v1/antrean-kms`, `GET /api/v1/panggilan-kms`, `POST /api/v1/antrean-kms/:id/panggilan` | `lib/antrean-kms.ts` | — | Layar KMS & ruang tunggu suara |
| `GET/POST/PATCH /api/v1/antrean` | `lib/antrean-kms.ts` | Ya | Check-in QR & status antrean |
| `POST /api/v1/antrean/:id/konfirmasi-kms` | `lib/antrean-kms.ts` | — | Konfirmasi selesai KMS |
| `POST /api/v1/lembar`, `GET /api/v1/lembar/:token` | `lib/lembar.ts` | — | Bagikan & baca hasil WA |
| `GET/POST/PATCH /api/v1/sasaran/*` | `lib/sasaran.ts` | Ya | Sasaran, impor Excel, tutup/reset sesi |
| `GET /api/v1/laporan/*` | `lib/laporan.ts`, `lib/laporan-meja-kms.ts`, `lib/laporan-tumbuh-kembang.ts` | — | Rekap & ekspor Excel |
| `GET /api/v1/periode`, `GET /api/v1/beranda`, `PUT /api/v1/beranda/hari-h` | `lib/beranda.ts` | — | Dasbor & jadwal Hari-H |
| `GET/POST/PATCH /api/pengguna` | `lib/pengguna.ts` | — | Pengaturan akun pengguna |
| `GET/POST /api/v1/pelatihan/*` | `pages/pelatihan.tsx` | — | Kontrol mode pelatihan |

---

## BAB 5: KONFIGURASI JARINGAN, DOCKER & ALUR PERMINTAAN

### 5.1 Jalur Proxy Pengembangan vs Produksi Docker
1. **Pengembangan Lokal:**
   - Web Portal (Vite): `http://localhost:5173`.
   - REST API (Express): `http://127.0.0.1:4321`.
   - `client/vite.config.ts` meneruskan `/api` ke `process.env.API ?? 'http://127.0.0.1:4321'` dengan `xfwd: true`.
2. **Produksi Docker Compose (Satu Origin):**
   - Container `app` menjalankan Express pada porta `4321` dan menyajikan build statis `client/dist` sekaligus `/api/*` dari satu origin.
   - Reverse proxy **Caddy** (`--profile caddy`, porta `80`/`443`), **Nginx**, atau **Cloudflare Named Tunnel** (`--profile tunnel`) berada di depan `app:4321` dengan `TRUST_PROXY=1` dan `COOKIE_SECURE=auto`.
   - Seluruh skema migrasi (`001`–`042`), standar WHO LMS, dan bootstrap akun admin dijalankan otomatis oleh `docker/entrypoint.sh` sebelum server HTTP menerima request.
   - Aplikasi Android menggunakan REST API HTTPS ini melalui WebView lokal (origin `null` yang diizinkan otomatis di CORS `/api/v1`).

### 5.2 Alur Transaksi & Jejak Audit (`audit`)
Setiap mutasi basis data kritis dieksekusi di dalam `dalamTransaksi(pool, meta, callback)` (`server/src/db/transaksi.ts`):
- Menetapkan identitas pelaku (`pengguna`, `sumber`) secara *transaction-local* menggunakan `set_config(..., true)` sehingga aman dipakai di balik transaction pooler seperti PgBouncer / Supabase porta `6543`.
- Trigger PostgreSQL merekam perubahan `INSERT`, `UPDATE`, dan `DELETE` secara otomatis ke tabel `audit` (`data_sebelum` dan `data_sesudah` JSONB).
- Bila pencatatan audit gagal, transaksi mutasi data ikut dibatalkan (*rollback*) demi konsistensi ACID.

---
*Dokumen ini merupakan spesifikasi kontrak REST API resmi SIMPATIK Posyandu (versi 3.0, 30 Desember 2026).*
