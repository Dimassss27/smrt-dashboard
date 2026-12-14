This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Daily Movement: MySQL and Prisma

Daily Movement stores uploaded IN and OUT counts in MySQL. The dashboard loads
the saved records on opening, and closing the upload notification does not
delete them. A repeated upload replaces only the supplied direction for the
same date and carrier; the other direction remains unchanged. Import a template
to provide opening stock. HTR files do not contain opening stock, so it remains
zero until a template provides it. Uploading a template replaces **both** IN
and OUT for the dates and carriers in that template, including zero values;
make sure its movement values are correct before uploading it. Dashboard
movement data is not seeded with example movements.

1. Start a MySQL 8 server. In DBeaver, connect to it and create an empty
   database, for example:

   ```sql
   CREATE DATABASE smrt_dashboard CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```

2. In the project root, add a connection URL to `.env.local` (or `.env`).
   Replace the placeholders with your own MySQL account and password; do not
   commit this file or send its contents to others.

   ```env
   DATABASE_URL="mysql://USER:PASSWORD@127.0.0.1:3306/smrt_dashboard"
   ```

   Percent-encode special characters in the username and password. The MySQL
   account needs permissions to connect to the database, apply migrations, and
   read and write its tables.

3. From the project directory, run:

   ```powershell
   npm install
   npm run db:generate
   npm run db:migrate
   npm run dev
   ```

4. Upload the IN and OUT files again: data previously held only in the browser
   cannot be recovered after it was cleared or the page was reloaded. In
   DBeaver, refresh the schema and inspect the `daily_movement` table. Count
   columns contain JSON objects keyed by container type.

The `db:generate` and `db:migrate` scripts load environment files using the same
rules as Next.js, including `.env.local`. If the database is unavailable or the migration has not been applied, the
dashboard reports an error and does not claim that uploads were saved. Restart
the Next.js server after changing `.env`.

## Accounts, roles and AI Chat history

Accounts live in the `app_user` table (scrypt-hashed passwords, `role` and
`division` per account). Login sets an httpOnly signed session cookie; the
Daily Movement, AI Chat and chat-history APIs require it, and chat history
(`chat_session`) belongs to the logged-in user.

1. Add `AUTH_SECRET` (random, 32+ characters) to `.env.local`.
2. Run `npm run db:migrate`, then `npm run db:seed` once. The seed creates one
   account per division and prints random passwords a single time.
3. Users with the `it` role manage accounts at **Kelola Akun**
   (`/dashboard/users`): create, change division, reset password,
   deactivate or delete. At least one active IT admin must remain.

AI Chat uses Groq when `GROQ_API_KEY` is set in `.env.local`. Restart the
server after changing `.env.local`. Configure MySQL backups separately, and
serve the app over HTTPS before exposing it beyond a trusted network.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Automatic HTR backup

Daily Movement menyediakan `POST /api/daily-movement/sync`. Endpoint ini
mengambil data IN dan OUT dari HTR, lalu melakukan upsert untuk tanggal yang
diminta. Konfigurasikan request API di `.env.local`; jangan commit nilai
header atau token:

```env
HTR_API_URL="http://jkt.smartidlogistics.com/Api/api/TCntrTask/CntrTaskWithTotalQuery"
HTR_API_METHOD="POST"
HTR_TIMEZONE="Asia/Jakarta"
HTR_SYNC_SECRET="isi-secret-random-minimal-32-karakter"
HTR_API_TOKEN_HEADER="Authorization"
HTR_API_TOKEN="Bearer <token-fallback>"
HTR_API_HEADERS='{}'
HTR_INBOUND_QUERY='{}'
HTR_OUTBOUND_QUERY='{}'

# Auto-login HTR berdasarkan request login yang terlihat di Network browser.
# Kosongkan jika belum ada endpoint login dan gunakan HTR_API_TOKEN manual.
HTR_LOGIN_URL="http://10.2.188.10:8101/Api/api/SysUser/Login"
HTR_LOGIN_METHOD="POST"
HTR_LOGIN_USERNAME_FIELD="userName"
HTR_LOGIN_PASSWORD_FIELD="userPass"
HTR_LOGIN_PASSWORD_FORMAT="md5"
HTR_USERNAME="<id-login-htr>"
HTR_PASSWORD="<password-login-htr>"
HTR_LOGIN_HEADERS='{"accept":"application/json, text/plain, */*","content-type":"application/json;charset=UTF-8","referer":"http://10.2.188.10:8101/"}'
# Jika login memakai field/body tambahan, gunakan body JSON di sini.
# Placeholder {username} dan {password} akan diganti otomatis.
HTR_LOGIN_BODY='{}'
# Body Inbound/Outbound sudah memiliki default sesuai request HTR.
# Isi hanya jika request HTR Anda membutuhkan field tambahan.
```

Sesuaikan body/query dengan request yang terlihat di Network pada halaman HTR.
Placeholder `{date}` diganti otomatis dengan `YYYY-MM-DD`. Saat server Next.js
berjalan, scheduler internal akan memanggil sinkronisasi otomatis setiap pukul
00:00 sesuai `HTR_TIMEZONE`.

```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/daily-movement/sync" -Headers @{ Authorization = "Bearer $env:HTR_SYNC_SECRET" }
```

Perintah tersebut hanya untuk uji manual dengan body `{"date":"2026-12-07"}`.
Jalankan `npm run start` dan biarkan aplikasi tetap hidup; Windows Task
Scheduler tidak diperlukan. Set `HTR_SCHEDULER_ENABLED="false"` jika scheduler
internal ingin dimatikan.

### Daily Movement email via SMTP

Set konfigurasi berikut di `.env.local`. Password SMTP jangan dikirim atau
di-commit ke repository:

```env
SMTP_HOST="smtp.office365.com"
SMTP_PORT="587"
SMTP_SECURE="false"
SMTP_USER="Dimas@smartidlogistics.com"
SMTP_PASSWORD="isi-password-atau-app-password"
SMTP_FROM="Dimas@smartidlogistics.com"
SMTP_TO="ali@smartidlogistics.com"
SMTP_CC=""
SMTP_SUBJECT="Daily Movement Report - {date}"
```

Pada pukul 00:00 aplikasi mengambil dan menyimpan data hari sebelumnya. Menu
**Auto Email** untuk Equipment dan IT mengatur status, waktu, hari pengiriman,
dan penerima laporan tersebut. Waktu menggunakan `HTR_TIMEZONE` (default
`Asia/Jakarta`). Pada penggunaan pertama, penerima diinisialisasi dari `SMTP_TO`
dan jadwal default pukul 07:00 setiap hari; setelah itu perubahan penerima
dilakukan di dashboard. `SMTP_CC`, jika diisi, tetap dikirim sebagai CC tambahan
dan hanya dapat diubah pada konfigurasi server.

Untuk menjalankan server sebagai Windows Scheduled Task yang aktif saat login:

```powershell
npm run build
npm run setup:windows
```

Task bernama `SMRT-AI-Dashboard-Server` menjalankan `next start`, mendengarkan port
3000, dan merestart proses jika server berhenti. Setelah login Windows, jadwal
Auto Email berjalan dari proses Next.js meski browser tidak dibuka.

Jalankan `npm run db:migrate` dan `npm run db:generate` setelah update. Aplikasi
harus tetap berjalan pada waktu yang dijadwalkan; jadwal yang terlewat saat
aplikasi mati tidak dikirim otomatis kemudian. Email hanya dikirim jika ada data
untuk hari sebelumnya. Tanggal pengiriman disimpan agar restart atau beberapa
instance tidak mengirim laporan yang sama dua kali. Restart aplikasi setelah
mengubah `.env.local`.

Untuk tes tanpa menunggu jadwal, panggil endpoint berikut dengan tanggal yang
sudah ada di database:

```powershell
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:3000/api/daily-movement/email" `
  -Headers @{ Authorization = ("Bearer " + $env:HTR_SYNC_SECRET) } `
  -Body '{"date":"2026-12-07"}' `
  -ContentType "application/json"
```
