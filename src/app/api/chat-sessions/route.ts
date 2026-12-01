import { prisma } from "@/lib/prisma";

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

function dbError() {
  return Response.json({ error: "Database tidak dapat diakses" }, { status: 503 });
}

export async function GET(req: Request) {
  const userId = new URL(req.url).searchParams.get("userId") ?? "";
  if (!ID_PATTERN.test(userId)) return Response.json({ error: "userId tidak valid" }, { status: 400 });

  try {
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
  } catch {
    return dbError();
  }
}

export async function PUT(req: Request) {
  let body: { userId?: unknown; session?: Record<string, unknown> };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Request tidak valid" }, { status: 400 });
  }

  const { userId, session } = body;
  if (typeof userId !== "string" || !ID_PATTERN.test(userId) || !session || typeof session !== "object") {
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
  } catch {
    return dbError();
  }
}

export async function DELETE(req: Request) {
  const params = new URL(req.url).searchParams;
  const userId = params.get("userId") ?? "";
  const id = params.get("id") ?? "";
  if (!ID_PATTERN.test(userId) || !ID_PATTERN.test(id)) {
    return Response.json({ error: "Parameter tidak valid" }, { status: 400 });
  }

  try {
    await prisma.chatSession.deleteMany({ where: { id, userId } });
    return Response.json({ ok: true });
  } catch {
    return dbError();
  }
}
