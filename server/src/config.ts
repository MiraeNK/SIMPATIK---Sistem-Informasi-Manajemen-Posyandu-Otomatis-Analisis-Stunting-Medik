/**
 * Konfigurasi server — satu-satunya tempat yang membaca variabel lingkungan
 * untuk urusan jaringan dan berkas statis.
 *
 * Saat dipublikasikan ke server, cukup atur variabel lingkungan (HOST, PORT,
 * TRUST_PROXY, WEB_DIST, NODE_ENV). Tidak ada kode lain yang perlu diubah.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * 4321, bukan 3000.
 *
 * Port 3000 adalah port pengembangan paling ramai di mesin mana pun, dan pada
 * Windows tabrakannya tidak berbunyi: proses kedua tetap dapat mengikat port
 * yang sama, mengaku siap, lalu permintaan mendarat di aplikasi yang lain.
 */
const PORTA_BAWAAN = 4321;
const PORTA_WEB_BAWAAN = 5173;

/**
 * Bawaannya 127.0.0.1. Untuk QA satu jaringan (mulai.bat) HOST disetel
 * 0.0.0.0 agar tablet dapat menjangkaunya lewat IP PC.
 */
const ALAMAT_BAWAAN = "127.0.0.1";

const AKAR_PROYEK = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
);

function bacaPorta(nilai: string | undefined, bawaan: number, nama: string): number {
    if (nilai === undefined || nilai.trim() === "") return bawaan;

    const porta = Number(nilai);
    if (!Number.isInteger(porta) || porta < 1 || porta > 65535) {
        throw new Error(`${nama} tidak valid: "${nilai}".`);
    }
    return porta;
}

export type ModeCookieSecure = "auto" | "true" | "false";

export interface KonfigurasiServer {
    /** "production" bila dijalankan sebagai server publik. */
    produksi: boolean;
    porta: number;
    alamat: string;
    /** Porta Vite; hanya dipakai layanan discovery tablet. */
    portaWeb: number;
    /** Nilai `trust proxy` Express: "loopback", jumlah hop, atau daftar IP. */
    trustProxy: string | number | boolean;
    /** Folder hasil `vite build` yang disajikan Express bila ada. */
    folderWeb: string;
    /**
     * Origin publik kanonik server, mis. `https://simpatik.kampus.ac.id` (tanpa path/garis miring akhir).
     * Bila kosong, base URL dideteksi otomatis dari header `Host` dan `X-Forwarded-Proto`.
     */
    publicBaseUrl: string | null;
    /** Daftar origin tambahan yang diizinkan untuk CORS `/api/v1` (mis. domain frontend terpisah). */
    corsAllowedOrigins: string[];
    /** Mode flag `Secure` pada cookie sesi (`auto`, `true`, atau `false`). */
    cookieSecure: ModeCookieSecure;
    /** Identitas node server untuk header `X-Simpatik-Server` (opsional). */
    serverId: string | null;
    /** Apakah fitur Mode Pelatihan (sandbox schema terpisah) aktif. */
    pelatihanAktif: boolean;
}

const POLA_ORIGIN = /^https?:\/\/[^/\s]+$/;

function bacaPublicBaseUrl(nilai: string | undefined): string | null {
    const bersih = (nilai ?? "").trim().replace(/\/+$/, "");
    if (bersih === "") return null;
    if (!POLA_ORIGIN.test(bersih)) {
        throw new Error(
            `PUBLIC_BASE_URL tidak valid: "${nilai}". Gunakan origin saja tanpa path, mis. https://simpatik.kampus.ac.id`,
        );
    }
    return bersih;
}

function bacaCorsOrigins(nilai: string | undefined): string[] {
    const hasil = new Set<string>();
    for (const mentah of (nilai ?? "").split(",")) {
        const bersih = mentah.trim().replace(/\/+$/, "");
        if (bersih === "") continue;
        if (POLA_ORIGIN.test(bersih)) {
            hasil.add(bersih);
        }
    }
    return [...hasil].slice(0, 20);
}

function bacaCookieSecure(nilai: string | undefined, produksi: boolean): ModeCookieSecure {
    const bersih = (nilai ?? "").trim().toLowerCase();
    if (bersih === "") return produksi ? "true" : "false";
    if (bersih === "auto" || bersih === "true" || bersih === "false") return bersih;
    throw new Error(`COOKIE_SECURE tidak valid: "${nilai}". Pilih auto, true, atau false.`);
}

function bacaTrustProxy(nilai: string | undefined): string | number | boolean {
    if (nilai === undefined || nilai.trim() === "") return "loopback";
    if (nilai === "true") return true;
    if (nilai === "false") return false;
    if (/^\d+$/.test(nilai)) return Number(nilai);
    return nilai;
}

export function deteksiBaseUrl(
    req: { protocol?: string; host?: string; get(name: string): string | undefined },
    konfigurasi: Pick<KonfigurasiServer, "publicBaseUrl">,
): string {
    if (konfigurasi.publicBaseUrl) return konfigurasi.publicBaseUrl;
    const host = (req.host ?? req.get("host") ?? "").trim();
    const proto = req.protocol === "https" ? "https" : "http";
    if (host !== "" && !/[/\s]/.test(host)) {
        return `${proto}://${host}`;
    }
    return `http://127.0.0.1:${PORTA_BAWAAN}`;
}

export function muatKonfigurasi(
    env: NodeJS.ProcessEnv = process.env,
): KonfigurasiServer {
    const alamat = (env.HOST ?? ALAMAT_BAWAAN).trim();
    if (alamat === "") {
        throw new Error("HOST tidak boleh kosong.");
    }
    const produksi = env.NODE_ENV === "production";
    const idMentah = (env.SERVER_ID ?? "").trim().slice(0, 40);
    const pelatihan = (env.PELATIHAN_AKTIF ?? "").trim().toLowerCase();

    return {
        produksi,
        porta: bacaPorta(env.PORT, PORTA_BAWAAN, "PORT"),
        alamat,
        portaWeb: bacaPorta(env.PORT_WEB, PORTA_WEB_BAWAAN, "PORT_WEB"),
        trustProxy: bacaTrustProxy(env.TRUST_PROXY),
        folderWeb: path.resolve(
            AKAR_PROYEK,
            env.WEB_DIST ?? "client/dist",
        ),
        publicBaseUrl: bacaPublicBaseUrl(env.PUBLIC_BASE_URL),
        corsAllowedOrigins: bacaCorsOrigins(env.CORS_ALLOWED_ORIGINS),
        cookieSecure: bacaCookieSecure(env.COOKIE_SECURE, produksi),
        serverId: idMentah === "" ? null : idMentah,
        pelatihanAktif: pelatihan === "1" || pelatihan === "true",
    };
}
