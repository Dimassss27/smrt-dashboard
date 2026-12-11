import { guard } from "@/lib/auth";
import { parseEmailSchedule } from "@/lib/email-schedule";
import { getEmailSchedule, saveEmailSchedule } from "@/lib/email-schedule-store";

export async function GET() {
  const denied = await guard(["equipment", "it"]);
  if (denied) return denied;
  try {
    return Response.json({ schedule: await getEmailSchedule(), timeZone: process.env.HTR_TIMEZONE || "Asia/Jakarta" }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Failed to load Daily Movement email schedule", error);
    return Response.json({ error: "Gagal memuat jadwal email. Periksa database dan migrasi." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  const denied = await guard(["equipment", "it"]);
  if (denied) return denied;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Format permintaan tidak valid." }, { status: 400 });
  }
  const schedule = parseEmailSchedule(body);
  if (!schedule) return Response.json({ error: "Jadwal atau alamat email tidak valid. Jadwal aktif memerlukan hari dan penerima." }, { status: 400 });
  try {
    await saveEmailSchedule(schedule);
    return Response.json({ schedule });
  } catch (error) {
    console.error("Failed to save Daily Movement email schedule", error);
    return Response.json({ error: "Gagal menyimpan jadwal email. Periksa database dan migrasi." }, { status: 503 });
  }
}