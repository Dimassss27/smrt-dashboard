// Membuat akun awal per divisi (hanya yang belum ada). Password acak dicetak sekali ke terminal.
const { loadEnvConfig } = require("@next/env");
const { randomBytes, scryptSync } = require("node:crypto");

loadEnvConfig(process.cwd());
const { PrismaClient } = require("@prisma/client");

const ROLES_SEED = [
  { code: "finance", division: "Finance & Billing" },
  { code: "equipment", division: "Equipment & Depot" },
  { code: "operational", division: "Operations & Management" },
  { code: "repair", division: "Repair Operation" },
  { code: "hrmanagement", division: "HR Management" },
  { code: "it", division: "Information Technology" },
  { code: "surveyor", division: "Surveyor Division" },
];

const ACCOUNTS = [
  { name: "Dewi Rahmawati", role: "finance" },
  { name: "Dimas", role: "equipment" },
  { name: "Ahmad Fauzi", role: "operational" },
  { name: "Rudi Repair", role: "repair" },
  { name: "Hana HR", role: "hrmanagement" },
  { name: "Ivan IT", role: "it" },
  { name: "Sari Surveyor", role: "surveyor" },
];

// Format harus sama dengan src/lib/auth.ts (scrypt$N$salt$hash)
function hashPassword(password) {
  const N = 16384;
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64, { N });
  return `scrypt$${N}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

async function main() {
  const prisma = new PrismaClient();
  try {
    for (const r of ROLES_SEED) {
      await prisma.role.upsert({ where: { code: r.code }, update: { division: r.division }, create: r });
    }
    let created = 0;
    for (const account of ACCOUNTS) {
      const exists = await prisma.user.findUnique({ where: { name: account.name } });
      if (exists) continue;
      const password = randomBytes(9).toString("base64url");
      await prisma.user.create({ data: { ...account, passwordHash: hashPassword(password) } });
      console.log(`${account.name.padEnd(16)} ${password}`);
      created++;
    }
    console.log(created ? `\n${created} akun dibuat. Simpan password di atas, tidak ditampilkan lagi.` : "Semua akun awal sudah ada.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Seed gagal:", err.message);
  process.exitCode = 1;
});
