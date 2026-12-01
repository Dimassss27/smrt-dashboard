// Pemakaian: npm run db:hash -- "PasswordBaru123"
// Hasilnya ditempel ke kolom passwordHash di app_user (format harus scrypt$N$salt$hash).
const { randomBytes, scryptSync } = require("node:crypto");

const password = process.argv[2];
if (!password || password.length < 8) {
  console.error('Pemakaian: npm run db:hash -- "password minimal 8 karakter"');
  process.exit(1);
}
const N = 16384;
const salt = randomBytes(16);
const hash = scryptSync(password, salt, 64, { N });
console.log(`scrypt$${N}$${salt.toString("hex")}$${hash.toString("hex")}`);
