import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import express from 'express';
import type { Pool } from 'pg';

import { muatKonfigurasi } from '../src/config.ts';
import { daftarServerPublik, ruteAplikasi } from '../src/http/aplikasi-controller.ts';
import { buatApp } from '../src/http/app.ts';
import { pasangCookieSesi } from '../src/http/cookie.ts';

async function denganServer(
    app: express.Express,
    fn: (baseUrl: string) => Promise<void>,
): Promise<void> {
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const addr = server.address() as AddressInfo;
    try {
        await fn(`http://127.0.0.1:${addr.port}`);
    } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve, reject) => server.close(e => (e ? reject(e) : resolve())));
    }
}

test('muatKonfigurasi memvalidasi PUBLIC_BASE_URL, CORS_ALLOWED_ORIGINS, dan COOKIE_SECURE', () => {
    const cfg = muatKonfigurasi({
        NODE_ENV: 'production',
        PUBLIC_BASE_URL: 'https://simpatik.kampus.ac.id///',
        CORS_ALLOWED_ORIGINS: 'https://portal.kampus.ac.id/, http://192.168.1.5:5173, invalid',
        COOKIE_SECURE: 'auto',
        SERVER_ID: 'utama',
        PELATIHAN_AKTIF: '1',
    });
    assert.equal(cfg.publicBaseUrl, 'https://simpatik.kampus.ac.id');
    assert.deepEqual(cfg.corsAllowedOrigins, ['https://portal.kampus.ac.id', 'http://192.168.1.5:5173']);
    assert.equal(cfg.cookieSecure, 'auto');
    assert.equal(cfg.serverId, 'utama');
    assert.equal(cfg.pelatihanAktif, true);

    assert.throws(() => muatKonfigurasi({ PUBLIC_BASE_URL: 'https://simpatik.kampus.ac.id/api' }));
    assert.throws(() => muatKonfigurasi({ COOKIE_SECURE: 'kadang' }));
});

test('daftarServerPublik menurunkan PUBLIC_BASE_URL HTTPS dan menghapus duplikat', () => {
    assert.deepEqual(
        daftarServerPublik({
            PUBLIC_BASE_URL: 'https://utama.kampus.ac.id/',
            SERVER_PUBLIK: 'https://utama.kampus.ac.id/api/v1, https://cadangan.kampus.ac.id/api/v1',
        }),
        ['https://utama.kampus.ac.id/api/v1', 'https://cadangan.kampus.ac.id/api/v1'],
    );
    assert.deepEqual(daftarServerPublik({ PUBLIC_BASE_URL: 'http://127.0.0.1:4321' }), []);
});

test('GET /api/v1/info memakai PUBLIC_BASE_URL bila disetel dan tidak membocorkan rahasia', async () => {
    const pool = { query() { throw new Error('Tidak boleh mengakses database'); } } as unknown as Pool;
    const cfg = muatKonfigurasi({
        NODE_ENV: 'production',
        PUBLIC_BASE_URL: 'https://simpatik.contoh.ac.id',
        SERVER_ID: 'node-1',
        PELATIHAN_AKTIF: '1',
        TRUST_PROXY: '1',
    });
    const oldSecret = process.env.LEMBAR_RAHASIA;
    const oldDb = process.env.DATABASE_URL;
    process.env.LEMBAR_RAHASIA = 'rahasia-super-panjang-tidak-boleh-bocor-123456';
    process.env.DATABASE_URL = 'postgres://user:pass@db:5432/secret';
    try {
        await denganServer(buatApp(pool, cfg), async (base) => {
            const res = await fetch(`${base}/api/v1/info`);
            assert.equal(res.status, 200);
            assert.equal(res.headers.get('cache-control'), 'no-store');
            assert.equal(res.headers.get('x-simpatik-server'), 'node-1');
            const teks = await res.text();
            assert.equal(teks.includes('rahasia-super-panjang'), false);
            assert.equal(teks.includes('postgres://'), false);
            const data = JSON.parse(teks) as Record<string, unknown>;
            assert.equal(data.baseUrl, 'https://simpatik.contoh.ac.id');
            assert.equal(data.apiBaseUrl, 'https://simpatik.contoh.ac.id/api/v1');
            assert.equal(data.authBaseUrl, 'https://simpatik.contoh.ac.id/api');
            assert.deepEqual(data.serverFailover, ['https://simpatik.contoh.ac.id/api/v1']);
            const endpoints = data.endpoints as Record<string, string>;
            assert.equal(endpoints.kesehatan, '/api/v1/kesehatan');
            assert.equal(endpoints.laporanSasaranUnduh, '/api/v1/laporan/sasaran/unduh');
            assert.equal(endpoints.sop, '/api/sop');
        });
    } finally {
        if (oldSecret === undefined) delete process.env.LEMBAR_RAHASIA;
        else process.env.LEMBAR_RAHASIA = oldSecret;
        if (oldDb === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = oldDb;
    }
});

test('GET /api/v1/info dan /aplikasi/server deteksi otomatis dari proxy HTTPS saat env kosong', async () => {
    const pool = { query() { throw new Error('Tidak boleh mengakses database'); } } as unknown as Pool;
    const oldPub = process.env.PUBLIC_BASE_URL;
    const oldSrv = process.env.SERVER_PUBLIK;
    delete process.env.PUBLIC_BASE_URL;
    delete process.env.SERVER_PUBLIK;
    const folder = mkdtempSync(path.join(os.tmpdir(), 'rilis-auto-'));
    try {
        const cfg = muatKonfigurasi({ TRUST_PROXY: '1' });
        await denganServer(buatApp(pool, cfg), async (base) => {
            const res = await fetch(`${base}/api/v1/info`, {
                headers: { 'X-Forwarded-Proto': 'https', 'X-Forwarded-Host': 'baru.kampus.ac.id' },
            });
            const data = (await res.json()) as { baseUrl: string; apiBaseUrl: string; serverFailover: string[] };
            assert.equal(data.baseUrl, 'https://baru.kampus.ac.id');
            assert.equal(data.apiBaseUrl, 'https://baru.kampus.ac.id/api/v1');
            assert.deepEqual(data.serverFailover, ['https://baru.kampus.ac.id/api/v1']);
        });

        const app = express();
        app.set('trust proxy', 1);
        app.use('/api/v1', ruteAplikasi(folder, []));
        await denganServer(app, async (base) => {
            const httpsRes = await fetch(`${base}/api/v1/aplikasi/server`, {
                headers: { 'X-Forwarded-Proto': 'https', 'X-Forwarded-Host': 'baru.kampus.ac.id' },
            });
            assert.deepEqual(await httpsRes.json(), { server: ['https://baru.kampus.ac.id/api/v1'] });

            const httpRes = await fetch(`${base}/api/v1/aplikasi/server`);
            assert.deepEqual(await httpRes.json(), { server: [] });
        });
    } finally {
        rmSync(folder, { recursive: true, force: true });
        if (oldPub === undefined) delete process.env.PUBLIC_BASE_URL;
        else process.env.PUBLIC_BASE_URL = oldPub;
        if (oldSrv === undefined) delete process.env.SERVER_PUBLIK;
        else process.env.SERVER_PUBLIK = oldSrv;
    }
});

test('COOKIE_SECURE=auto hanya menambah flag Secure pada permintaan HTTPS', async () => {
    const oldMode = process.env.COOKIE_SECURE;
    const oldEnv = process.env.NODE_ENV;
    process.env.COOKIE_SECURE = 'auto';
    process.env.NODE_ENV = 'production';
    try {
        const app = express();
        app.set('trust proxy', 1);
        app.get('/uji', (req, res) => {
            pasangCookieSesi(res, 'token-uji', req.secure);
            res.json({ ok: true });
        });
        await denganServer(app, async (base) => {
            const httpRes = await fetch(`${base}/uji`);
            const httpCookie = httpRes.headers.get('set-cookie') ?? '';
            assert.equal(/;\s*Secure/i.test(httpCookie), false);

            const httpsRes = await fetch(`${base}/uji`, {
                headers: { 'X-Forwarded-Proto': 'https' },
            });
            const httpsCookie = httpsRes.headers.get('set-cookie') ?? '';
            assert.equal(/;\s*Secure/i.test(httpsCookie), true);
        });
    } finally {
        if (oldMode === undefined) delete process.env.COOKIE_SECURE;
        else process.env.COOKIE_SECURE = oldMode;
        if (oldEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = oldEnv;
    }
});

test('CORS_ALLOWED_ORIGINS mengizinkan origin terdaftar dan menolak origin asing', async () => {
    const pool = { query() { throw new Error('Preflight tidak boleh mengakses database'); } } as unknown as Pool;
    const cfg = muatKonfigurasi({ CORS_ALLOWED_ORIGINS: 'https://frontend.kampus.ac.id' });
    await denganServer(buatApp(pool, cfg), async (base) => {
        const ok = await fetch(`${base}/api/v1/info`, {
            method: 'OPTIONS',
            headers: {
                Origin: 'https://frontend.kampus.ac.id',
                'Access-Control-Request-Method': 'GET',
            },
        });
        assert.equal(ok.status, 204);
        assert.equal(ok.headers.get('access-control-allow-origin'), 'https://frontend.kampus.ac.id');
        assert.equal(ok.headers.get('access-control-allow-credentials'), 'true');

        const blocked = await fetch(`${base}/api/v1/info`, {
            method: 'OPTIONS',
            headers: {
                Origin: 'https://asing.invalid',
                'Access-Control-Request-Method': 'GET',
            },
        });
        assert.equal(blocked.headers.get('access-control-allow-origin'), null);
    });
});
