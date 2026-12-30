/**
 * Bootstrap awal untuk database PostgreSQL baru (idempotent).
 *
 * Menyiapkan data Posyandu, daftar RT, dan satu akun admin awal (opsional)
 * berdasarkan variabel lingkungan tanpa pernah menimpa akun atau sandi yang
 * sudah ada dan tanpa mencetak kata sandi ke log.
 *
 *     node --experimental-strip-types --env-file-if-exists=.env db/bootstrap-awal.ts
 */

import { ATURAN_USERNAME, POLA_USERNAME } from '../src/auth/akun.ts';
import { hashKataSandi } from '../src/auth/kata-sandi.ts';
import { periksaSandi } from '../src/auth/sandi-umum.ts';
import { dapatkanPool, tutupPool } from '../src/db/pool.ts';
import { dalamTransaksi } from '../src/db/transaksi.ts';

function boolEnv(nilai: string | undefined): boolean {
    const bersih = (nilai ?? '').trim().toLowerCase();
    return bersih === '1' || bersih === 'true' || bersih === 'yes';
}

function bacaDaftarRt(mentah: string | undefined): string[] {
    const sumber = (mentah ?? '01,02,03,04,05,06,07').split(',');
    const hasil = new Set<string>();
    for (const item of sumber) {
        const bersih = item.trim();
        if (bersih !== '') {
            hasil.add(/^\d$/.test(bersih) ? `0${bersih}` : bersih);
        }
    }
    return [...hasil];
}

async function jalankan(): Promise<void> {
    const slug = (process.env.BOOTSTRAP_POSYANDU_SLUG ?? 'posyandu-tulip').trim().toLowerCase();
    const namaPosyandu = (process.env.BOOTSTRAP_POSYANDU_NAMA ?? 'Posyandu Tulip').trim();
    const rw = (process.env.BOOTSTRAP_POSYANDU_RW ?? '18').trim();
    const kelurahan = (process.env.BOOTSTRAP_POSYANDU_KELURAHAN ?? 'Citeureup').trim();
    const daftarRt = bacaDaftarRt(process.env.BOOTSTRAP_RT_LIST);

    const adminUsername = (process.env.BOOTSTRAP_ADMIN_USERNAME ?? '').trim().toLowerCase();
    const adminNama = (process.env.BOOTSTRAP_ADMIN_NAMA ?? 'Administrator SIMPATIK').trim();
    const adminSandi = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? '';
    const adminSuper = boolEnv(process.env.BOOTSTRAP_ADMIN_SUPER);
    const ikatPosyandu = boolEnv(process.env.BOOTSTRAP_ADMIN_BIND_POSYANDU);

    if (adminUsername !== '') {
        if (!POLA_USERNAME.test(adminUsername)) {
            throw new Error(`BOOTSTRAP_ADMIN_USERNAME tidak valid. ${ATURAN_USERNAME}`);
        }
        if (adminSandi === '') {
            throw new Error(
                'BOOTSTRAP_ADMIN_PASSWORD wajib diisi ketika BOOTSTRAP_ADMIN_USERNAME disetel.',
            );
        }
    }

    const pool = dapatkanPool();

    await dalamTransaksi(pool, { pengguna: null, sumber: 'bootstrap' }, async (klien) => {
        await klien.query(
            `INSERT INTO posyandu (nama, slug, rw, kelurahan)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (slug) DO UPDATE
                SET rw = COALESCE(posyandu.rw, EXCLUDED.rw),
                    kelurahan = COALESCE(posyandu.kelurahan, EXCLUDED.kelurahan)
                WHERE posyandu.rw IS NULL OR posyandu.kelurahan IS NULL`,
            [namaPosyandu, slug, rw, kelurahan],
        );

        const { rows: posyanduRows } = await klien.query<{ id: number }>(
            'SELECT id FROM posyandu WHERE slug = $1',
            [slug],
        );
        const posyanduId = posyanduRows[0].id;

        if (daftarRt.length > 0) {
            await klien.query(
                `INSERT INTO wilayah_rt (posyandu_id, rt, rw)
                 SELECT $1, rt, $2 FROM unnest($3::varchar[]) AS rt
                 ON CONFLICT (posyandu_id, rt, rw) DO NOTHING`,
                [posyanduId, rw, daftarRt],
            );
        }

        console.log(
            `[Bootstrap] Posyandu siap: ${namaPosyandu} (slug=${slug}, RW ${rw}, ${daftarRt.length} RT).`,
        );

        if (adminUsername === '') {
            console.log('[Bootstrap] BOOTSTRAP_ADMIN_USERNAME kosong; pembuatan akun admin dilewati.');
            return;
        }

        const { rows: ada } = await klien.query<{ id: number; super_admin: boolean }>(
            'SELECT id, super_admin FROM pengguna WHERE lower(username) = lower($1)',
            [adminUsername],
        );

        if (ada.length > 0) {
            const penggunaId = ada[0].id;
            if (!ada[0].super_admin && !adminSuper) {
                await klien.query(
                    `INSERT INTO pengguna_posyandu (pengguna_id, posyandu_id)
                     VALUES ($1, $2)
                     ON CONFLICT (pengguna_id, posyandu_id) DO NOTHING`,
                    [penggunaId, posyanduId],
                );
            }
            console.log(
                `[Bootstrap] Akun '${adminUsername}' sudah ada (id=${penggunaId}); kata sandi tidak diubah.`,
            );
            return;
        }

        const galatSandi = periksaSandi(adminSandi, { username: adminUsername, nama: adminNama });
        if (galatSandi !== null) {
            throw new Error(`BOOTSTRAP_ADMIN_PASSWORD tidak memenuhi syarat: ${galatSandi}`);
        }

        const hash = await hashKataSandi(adminSandi);
        const { rows: baru } = await klien.query<{ id: number }>(
            `INSERT INTO pengguna (nama, username, kata_sandi_hash, peran, wilayah_rt_id, aktif, super_admin)
             VALUES ($1, $2, $3, 'admin', NULL, true, $4)
             RETURNING id`,
            [adminNama, adminUsername, hash, adminSuper],
        );
        const penggunaId = baru[0].id;

        if (!adminSuper || ikatPosyandu) {
            await klien.query(
                `INSERT INTO pengguna_posyandu (pengguna_id, posyandu_id)
                 VALUES ($1, $2)
                 ON CONFLICT (pengguna_id, posyandu_id) DO NOTHING`,
                [penggunaId, posyanduId],
            );
        }

        console.log(
            `[Bootstrap] Akun admin '${adminUsername}' dibuat (id=${penggunaId}, superAdmin=${adminSuper}).`,
        );
    });
}

try {
    await jalankan();
} finally {
    await tutupPool();
}
