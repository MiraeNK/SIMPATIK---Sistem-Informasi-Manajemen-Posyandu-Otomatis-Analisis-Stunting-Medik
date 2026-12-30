/**
 * Perakitan aplikasi Express (middleware + rute), tanpa `listen`.
 *
 * Dipisah dari server.ts supaya pengujian dapat menyalakan aplikasi di porta
 * acak tanpa pustaka uji HTTP tambahan.
 */

import express from "express";
import { existsSync } from "node:fs";
import path from "node:path";
import type { Express, NextFunction, Request, Response } from "express";
import type { Pool } from "pg";

import { ruteAuth } from "./auth-controller.ts";
import { ruteAntrean } from "./antrean-controller.ts";
import { lupakanCacheBeranda, ruteBeranda } from "./beranda-controller.ts";
import { lupakanCacheSinkronisasi, ruteAnak } from "./anak-controller.ts";
import { ruteKonfirmasiWa } from './konfirmasi-wa-controller.ts';
import { ruteIkutLaporan } from './ikut-laporan-controller.ts';
import { ruteLembar } from "./lembar-controller.ts";
import { ruteLaporan } from "./laporan-controller.ts";
import { ruteSurveiKia } from './survei-kia-controller.ts';
import { sesiMiddleware, wajibJson } from "./middleware.ts";
import { rutePengguna } from "./pengguna-controller.ts";
import { ruteSasaran } from "./sasaran-controller.ts";
import { ruteSop } from "./sop-controller.ts";
import { ruteCluster } from "./cluster-controller.ts";
import { rutePerangkat } from './perangkat-controller.ts';
import { deteksiBaseUrl, muatKonfigurasi } from "../config.ts";
import type { KonfigurasiServer } from "../config.ts";
import { rutePelatihan } from './pelatihan-controller.ts';
import { daftarServerPublik, ruteAplikasi } from "./aplikasi-controller.ts";
import { lingkupPelatihan, poolOperasional } from './pelatihan-context.ts';

/**
 * Nama field tingkat atas saja, tanpa nilai: cukup untuk melacak format kiriman
 * APK yang gagal tanpa menyalin sandi atau data anak ke log. Tidak rekursif,
 * jadi badan bersarang sedalam apa pun tidak bisa menjatuhkan proses.
 */
function namaField(badan: unknown): string {
    if (badan === null || typeof badan !== "object" || Array.isArray(badan)) return "-";
    return JSON.stringify(Object.keys(badan).slice(0, 20).map((nama) => nama.slice(0, 40)));
}

export function buatApp(
    pool: Pool,
    konfigurasi: KonfigurasiServer = muatKonfigurasi(),
): Express {
    const app = express();
    const folderWeb = konfigurasi.folderWeb;
    const authPool = pool;
    pool = poolOperasional(authPool);

    // Di balik proxy Vite saat pengembangan, dan kemungkinan di balik proxy
    // lain saat produksi (atur lewat TRUST_PROXY). Tanpa ini `req.ip` selalu
    // alamat proxy-nya, dan pembatas percobaan masuk kehilangan artinya.
    app.set("trust proxy", konfigurasi.trustProxy);
    app.disable("x-powered-by");

    // Penanda server yang melayani (utama/kembar) untuk diagnosis; tanpa rahasia.
    const idServer = konfigurasi.serverId;
    if (idServer) {
        app.use((_req, res, next) => {
            res.set("X-Simpatik-Server", idServer);
            next();
        });
    }

    // Catat hasil login saja, tanpa password, token, cookie, atau badan permintaan.
    app.use((req, res, next) => {
        if (req.method === "POST" && ["/api/masuk", "/api/v1/masuk"].includes(req.path)) {
            res.once("finish", () => {
                const hasil: Record<number, string> = {
                    200: "berhasil", 400: "isian_tidak_valid", 401: "ditolak",
                    429: "terlalu_banyak_percobaan", 415: "format_bukan_json", 500: "galat_server",
                };
                console.log("[Login]", JSON.stringify({
                    waktu: new Date().toISOString(), ip: req.ip, rute: req.path,
                    username: typeof req.body?.username === "string" ? req.body.username.trim().slice(0, 32) : null,
                    status: res.statusCode,
                    sebab: res.locals.diagnostikLogin ?? hasil[res.statusCode] ?? "respons_lain",
                    usernameTerisi: typeof req.body?.username === "string" && req.body.username.trim() !== "",
                    kataSandiTerisi: typeof req.body?.kataSandi === "string" && req.body.kataSandi !== "",
                }));
            });
        }
        next();
    });

    // Impor Excel dikirim sebagai base64 JSON agar tetap dilindungi aturan
    // Content-Type/CSRF yang sama; parser Excel menegakkan batas file 3 MB, jadi
    // hanya dua rute itu yang butuh 4 MB. Rute lain cukup 512 KB: parser ini
    // jalan sebelum autentikasi, dan kiriman terbesar APK (heartbeat) ±15 KB.
    app.use(["/api/v1/sasaran/pratinjau", "/api/v1/sasaran/impor"], express.json({ limit: "4mb" }));
    app.use(express.json({ limit: "512kb" }));
    app.use(wajibJson);
    app.use(sesiMiddleware(authPool));

    // HTML tablet dibundel sebagai file lokal WebView sehingga origin-nya
    // `null`. Origin tambahan dapat diizinkan eksplisit via CORS_ALLOWED_ORIGINS.
    const originDiizinkan = new Set(konfigurasi.corsAllowedOrigins);
    app.use("/api/v1", (req, res, next) => {
        const origin = req.headers.origin;
        if (origin === "null" || (typeof origin === "string" && originDiizinkan.has(origin))) {
            res.set("Access-Control-Allow-Origin", origin);
            res.set("Vary", "Origin");
            res.set(
                "Access-Control-Allow-Headers",
                "Authorization, Content-Type, ngrok-skip-browser-warning, X-SIMpatik-Device-Id",
            );
            res.set(
                "Access-Control-Allow-Methods",
                "GET, POST, PUT, PATCH, OPTIONS",
            );
            if (origin !== "null") {
                res.set("Access-Control-Allow-Credentials", "true");
            }
        }

        if (req.method === "OPTIONS") {
            res.status(204).end();
            return;
        }

        next();
    });

    // Jejak tulis ringkas (tanpa isi body) agar kiriman APK yang gagal terlihat di log.
    app.use("/api", (req, res, next) => {
        res.once("finish", () => {
            if (req.method !== "GET" && res.statusCode < 400 && !/heartbeat|masuk|keluar/.test(req.path)) {
                lupakanCacheBeranda();
                lupakanCacheSinkronisasi();
            }
            if (/\/masuk/.test(req.path)) return;
            if (req.method === "GET" && res.statusCode < 400 && !/antrean|sinkronisasi|sasaran/.test(req.path)) return;
            console.log(
                `[Tulis] ${req.method} ${req.originalUrl.split("?")[0]} -> ${res.statusCode} mode=${res.getHeader("X-Simpatik-Mode") ?? "-"} ua=${String(req.headers["user-agent"] ?? "-").slice(0, 60)}`,
            );
            if (res.statusCode >= 400) {
                console.log(`[Galat Tulis ${res.statusCode}] ${req.method} ${req.originalUrl.split("?")[0]} user=${req.pengguna?.id ?? "-"} ip=${req.ip} field=${namaField(req.body)}`);
            }
        });
        next();
    });

    app.use('/api/v1',rutePelatihan(authPool));
    app.use("/api", ruteAuth(authPool));

    // Dipakai aplikasi Android untuk memeriksa jalur PC -> API -> PostgreSQL
    // sebelum kader mencoba masuk. Tidak mengungkap DSN atau rincian database.
    app.get("/api/v1/kesehatan", async (_req, res, next) => {
        try {
            await authPool.query("SELECT 1");
            res.json({
                status: "siap",
                database: "terhubung",
                waktuServer: new Date().toISOString(),
            });
        } catch (galat) {
            next(galat);
        }
    });

    // Metadata publik konfigurasi REST API agar domain baru/integrator
    // dapat menemukan base URL dan daftar endpoint tanpa menebak. Tidak memuat rahasia.
    const serverPublik = daftarServerPublik(
        konfigurasi.publicBaseUrl
            ? { ...process.env, PUBLIC_BASE_URL: konfigurasi.publicBaseUrl }
            : process.env,
    );
    app.get("/api/v1/info", (req, res) => {
        res.set("Cache-Control", "no-store");
        const baseUrl = deteksiBaseUrl(req, konfigurasi);
        const serverFailover =
            serverPublik.length > 0
                ? serverPublik
                : baseUrl.startsWith("https://")
                  ? [`${baseUrl}/api/v1`]
                  : [];

        res.json({
            aplikasi: "SIMPATIK Posyandu",
            versiApi: "v1",
            serverId: konfigurasi.serverId,
            baseUrl,
            apiBaseUrl: `${baseUrl}/api/v1`,
            authBaseUrl: `${baseUrl}/api`,
            mode: {
                produksi: konfigurasi.produksi,
                pelatihanAktif: konfigurasi.pelatihanAktif,
            },
            serverFailover,
            endpoints: {
                kesehatan: "/api/v1/kesehatan",
                info: "/api/v1/info",
                masukWeb: "/api/masuk",
                masukAplikasi: "/api/v1/masuk",
                keluarWeb: "/api/keluar",
                keluarAplikasi: "/api/v1/keluar",
                sesiAktif: "/api/saya",
                pengguna: "/api/pengguna",
                sop: "/api/sop",
                aplikasiServer: "/api/v1/aplikasi/server",
                aplikasiVersi: "/api/v1/aplikasi/versi",
                perangkatTerhubung: "/api/v1/perangkat-terhubung",
                heartbeat: "/api/v1/heartbeat",
                clusterContext: "/api/v1/cluster-context",
                sinkronisasi: "/api/v1/sinkronisasi",
                anak: "/api/v1/anak",
                pengukuran: "/api/v1/pengukuran",
                antrean: "/api/v1/antrean",
                antreanKms: "/api/v1/antrean-kms",
                panggilanKms: "/api/v1/panggilan-kms",
                sasaran: "/api/v1/sasaran",
                laporan: "/api/v1/laporan",
                laporanMejaKms: "/api/v1/laporan/meja-kms",
                laporanTumbuhKembang: "/api/v1/laporan/tumbuh-kembang",
                laporanUnduh: "/api/v1/laporan/unduh",
                laporanF1Unduh: "/api/v1/laporan/f1/unduh",
                laporanSasaranUnduh: "/api/v1/laporan/sasaran/unduh",
                beranda: "/api/v1/beranda",
                periode: "/api/v1/periode",
                lembar: "/api/v1/lembar",
                konfirmasiWhatsapp: "/api/v1/konfirmasi-whatsapp",
                ikutLaporan: "/api/v1/ikut-laporan",
                pelatihanStatus: "/api/v1/pelatihan/status",
                pelatihan: "/api/v1/pelatihan",
            },
        });
    });

    // Pembaruan APK tidak memakai database; dipasang sebelum lingkup pelatihan.
    app.use("/api/v1", ruteAplikasi(undefined, serverPublik));

    app.use('/api/sop', ruteSop());
    app.use('/api',lingkupPelatihan(authPool));
    app.use('/api',rutePengguna(pool));
    app.use('/api/v1', rutePerangkat(pool));

    app.use("/api/v1", ruteAnak(pool));
    app.use('/api/v1', ruteKonfirmasiWa(pool));
    app.use("/api/v1", ruteIkutLaporan(pool));
    app.use("/api/v1", ruteCluster(pool));
    app.use('/api/v1', ruteSurveiKia(pool));
    app.use("/api/v1", ruteAntrean(pool));
    app.use("/api/v1", ruteLembar(pool));
    app.use("/api/v1", ruteLaporan(pool));
    app.use("/api/v1", ruteBeranda(pool));
    app.use("/api/v1", ruteSasaran(pool));

    app.use("/api", (_req: Request, res: Response) => {
        res.status(404).json({ galat: "Rute tidak ada" });
    });

    // Saat disajikan bersama web statis atau tunnel, Express menjadi satu pintu untuk
    // website dan REST API. Dengan begitu satu domain tetap cukup untuk
    // browser petugas dan aplikasi Android.
    if (existsSync(folderWeb)) {
        app.use(express.static(folderWeb));
        app.use((req: Request, res: Response, next: NextFunction) => {
            if (req.method !== "GET" || !req.accepts("html")) {
                next();
                return;
            }
            res.sendFile(path.join(folderWeb, "index.html"));
        });
    }

    // Galat tak terduga tidak boleh bocor ke pemanggil: pesan pustaka basis
    // data kerap memuat potongan query beserta nilainya.
    app.use(
        (galat: Error & { status?: number; expose?: boolean }, req: Request, res: Response, _next: NextFunction) => {
            // Galat klien dari parser badan (JSON rusak 400, terlalu besar 413,
            // encoding asing 415) bukan galat server: jawab dengan statusnya,
            // tanpa mencetak stack ke log.
            const status = galat.status ?? 500;
            if (galat.expose && status >= 400 && status < 500) {
                console.log(`[Galat Klien ${status}] ${req.method} ${req.originalUrl.split("?")[0]} ip=${req.ip}`);
                if (!res.headersSent) {
                    res.status(status).json({
                        galat: status === 413 ? "Ukuran kiriman terlalu besar." : "Kiriman tidak dapat dibaca.",
                    });
                }
                return;
            }

            console.error(galat);

            if (!res.headersSent) {
                res.status(500).json({ galat: "Terjadi kesalahan di server" });
            }
        },
    );

    return app;
}
