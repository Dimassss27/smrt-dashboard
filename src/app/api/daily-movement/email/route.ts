import { guard } from "@/lib/auth";
import { sendDailyMovementReport } from "@/lib/daily-movement-email";

function authorizedByCron(request: Request): boolean {
  const secret = process.env.HTR_SYNC_SECRET;
  return Boolean(secret && request.headers.get("authorization") === "Bearer " + secret);
}

export async function POST(request: Request) {
  if (!authorizedByCron(request)) {
    const denied = await guard(["equipment", "it"]);
    if (denied) return denied;
  }
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || !("date" in body) || typeof body.date !== "string") {
      return Response.json({ error: "Body harus berisi date dengan format YYYY-MM-DD." }, { status: 400 });
    }
    const result = await sendDailyMovementReport(body.date);
    return Response.json({ ok: true, ...result });
  } catch (error) {
    console.error("Failed to send Daily Movement email", error);
    return Response.json({ error: error instanceof Error ? error.message : "Email laporan gagal dikirim." }, { status: 502 });
  }
}
