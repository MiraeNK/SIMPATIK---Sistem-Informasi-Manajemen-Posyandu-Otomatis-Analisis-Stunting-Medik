// Membuat server/.env berisi DATABASE_URL Supabase.
// Pemakaian:
//   SUPABASE_PROJECT_REF=<ref> node scripts/buat-env-supabase.cjs
//   atau: node scripts/buat-env-supabase.cjs <project-ref> [region]
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");

const tujuan = path.join(__dirname, "..", "server", ".env");
const projectRef = (process.argv[2] || process.env.SUPABASE_PROJECT_REF || "").trim();
const region = (process.argv[3] || process.env.SUPABASE_REGION || "ap-southeast-1").trim();

if (!/^[a-z0-9]{8,40}$/.test(projectRef)) {
    console.error("Pemakaian: node scripts/buat-env-supabase.cjs <project-ref> [region]");
    console.error("Atau setel SUPABASE_PROJECT_REF di environment.");
    process.exit(1);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
let sembunyi = false;
const tulisAsli = rl._writeToOutput.bind(rl);
rl._writeToOutput = (teks) => { if (!sembunyi) tulisAsli(teks); };

rl.question("Masukkan Database Password Supabase (input disembunyikan): ", (sandi) => {
    rl.close();
    console.log();
    if (sandi === "") {
        console.error("Kata sandi kosong, dibatalkan.");
        process.exit(1);
    }
    const url = `postgresql://postgres.${projectRef}:${encodeURIComponent(sandi)}@aws-0-${region}.pooler.supabase.com:6543/postgres`;
    fs.writeFileSync(tujuan, `DATABASE_URL=${url}\n`, "utf8");
    console.log("server/.env berhasil dibuat. Kata sandi tidak ditampilkan dan file tidak masuk Git.");
});
sembunyi = true;
