import { prisma } from "@/lib/prisma";
import { errorResponse, requireUser } from "@/lib/auth";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_MESSAGES = 200;
const MAX_PAYLOAD_CHARS = 2_000_000;
const MAX_SESSIONS_PER_USER = 100;

type StoredMessage = { role: "user" | "assistant"; content: string };

function isMessages(value: unknown): value is StoredMessage[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_MESSAGES &&
    value.every(
      (m) =>
        m &&
        typeof m === "object" &&
        ((m as StoredMessage).role === "user" || (m as StoredMessage).role === "assistant") &&
        typeof (m as StoredMessage).content === "string"
    )
  );
}

export async function GET() {
  try {
    const { id: userId } = await requireUser();
    const rows = await prisma.chatSession.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      take: MAX_SESSIONS_PER_USER,
    });
    return Response.json({
      sessions: rows.map((r) => ({
        id: r.id,
        title: r.title,
        preview: r.preview,
        model: r.model,
        date: r.createdAt.toISOString(),
        messages: r.messages,
      })),
    });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function PUT(req: Request) {
  let body: { session?: Record<string, unknown> };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Request tidak valid" }, { status: 400 });
  }

  const { session } = body;
  if (!session || typeof session !== "object") {
    return Response.json({ error: "Data tidak valid" }, { status: 400 });
  }
  const { id, title, preview, model, messages } = session;
  if (
    typeof id !== "string" || !ID_PATTERN.test(id) ||
    typeof title !== "string" || typeof preview !== "string" ||
    typeof model !== "string" || model.length > 64 ||
    !isMessages(messages)
  ) {
    return Response.json({ error: "Data sesi tidak valid" }, { status: 400 });
  }
  if (JSON.stringify(messages).length > MAX_PAYLOAD_CHARS) {
    return Response.json({ error: "Percakapan terlalu besar" }, { status: 413 });
  }

  try {
    const { id: userId } = await requireUser();
    const existing = await prisma.chatSession.findUnique({ where: { id }, select: { userId: true } });
    if (existing && existing.userId !== userId) {
      return Response.json({ error: "Sesi milik user lain" }, { status: 403 });
    }

    const data = { title: title.slice(0, 255), preview: preview.slice(0, 255), model, messages };
    await prisma.chatSession.upsert({
      where: { id },
      create: { id, userId, ...data },
      update: data,
    });

    const stale = await prisma.chatSession.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      skip: MAX_SESSIONS_PER_USER,
      select: { id: true },
    });
    if (stale.length > 0) {
      await prisma.chatSession.deleteMany({ where: { id: { in: stale.map((s) => s.id) } } });
    }
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!ID_PATTERN.test(id)) {
    return Response.json({ error: "Parameter tidak valid" }, { status: 400 });
  }

  try {
    const { id: userId } = await requireUser();
    await prisma.chatSession.deleteMany({ where: { id, userId } });
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
