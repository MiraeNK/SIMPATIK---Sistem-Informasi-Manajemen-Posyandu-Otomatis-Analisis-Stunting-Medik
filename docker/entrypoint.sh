#!/bin/sh
set -eu

cd /app/server

if [ -z "${DATABASE_URL:-}" ]; then
    echo "[SIMPATIK] ERROR: DATABASE_URL belum disetel." >&2
    exit 1
fi

echo "[SIMPATIK] Menunggu koneksi PostgreSQL..."
node -e '
const pg = require("pg");
const url = process.env.DATABASE_URL;
(async () => {
  for (let i = 1; i <= 30; i++) {
    const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 3000 });
    try {
      await client.connect();
      await client.query("SELECT 1");
      await client.end();
      process.exit(0);
    } catch (err) {
      try { await client.end(); } catch (_) {}
      console.log(`[SIMPATIK] Database belum siap (percobaan ${i}/30): ${err.code || err.message}`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  console.error("[SIMPATIK] Gagal terhubung ke PostgreSQL setelah 30 detik.");
  process.exit(1);
})();
'

if [ "${AUTO_MIGRATE:-true}" = "true" ]; then
    echo "[SIMPATIK] Menjalankan migrasi database..."
    node --experimental-strip-types db/migrate.ts
fi

if [ "${AUTO_SEED_LMS:-true}" = "true" ]; then
    echo "[SIMPATIK] Memastikan standar WHO LMS (906 baris) tersedia..."
    node --experimental-strip-types db/seed-standar-lms.ts
fi

if [ -n "${BOOTSTRAP_ADMIN_USERNAME:-}" ]; then
    echo "[SIMPATIK] Menjalankan bootstrap awal Posyandu & akun admin..."
    node --experimental-strip-types db/bootstrap-awal.ts
fi

echo "[SIMPATIK] Menjalankan server REST API & Web Portal di ${HOST:-0.0.0.0}:${PORT:-4321}..."
exec node --experimental-strip-types src/http/server.ts
