import { guard } from "@/lib/auth";
import { getPreviousDate, syncHtrDate } from "@/lib/htr-sync";

function authorizedByCron(request: Request): boolean {
  const secret = process.env.HTR_SYNC_SECRET;
  return Boolean(secret && request.headers.get("authorization") === "Bearer " + secret);
}

export async function POST(request: Request) {
  if (!authorizedByCron(request)) {
    const denied = await guard(["equipment", "it"]);
    if (denied) return denied;
  }
  let date = getPreviousDate();
  try {
    const body: unknown = await request.json();
    if (body && typeof body === "object" && "date" in body && typeof body.date === "string") date = body.date;
  } catch {
    // Empty request is valid: it means synchronize the previous day.
  }
  try {
    const result = await syncHtrDate(date);
    return Response.json({ ok: true, ...result });
  } catch (error) {
    console.error("Failed to synchronize HTR daily movement", error);
    return Response.json({ error: error instanceof Error ? error.message : "Sinkronisasi HTR gagal." }, { status: 502 });
  }
}
