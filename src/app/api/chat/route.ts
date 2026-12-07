import { streamText } from "ai";
import { openai } from "@ai-sdk/openai";
import { google } from "@ai-sdk/google";
import { anthropic } from "@ai-sdk/anthropic";
import { createGroq } from "@ai-sdk/groq";
import { simulateAIResponse } from "@/lib/mock-data/ai-responses";
import { prisma } from "@/lib/prisma";
import { guard, getCurrentUser } from "@/lib/auth";

const MAX_MESSAGES = 30;
const MAX_CONTENT_CHARS = 60000;

const GROQ_MODELS: Record<string, string> = {
  "groq-gpt-oss-120b": "openai/gpt-oss-120b",
  "groq-gpt-oss-20b": "openai/gpt-oss-20b",
};

// ── Model registry ────────────────────────────────────────────
function getModel(modelId: string) {
  if (GROQ_MODELS[modelId]) {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) return null;
    return createGroq({ apiKey })(GROQ_MODELS[modelId]);
  }
  switch (modelId) {
    case "gpt-4o":           return openai("gpt-4o");
    case "gpt-4o-mini":      return openai("gpt-4o-mini");
    case "gpt-3.5-turbo":    return openai("gpt-3.5-turbo");
    case "gemini-2.0-flash": return google("gemini-2.0-flash");
    case "gemini-1.5-pro":   return google("gemini-1.5-pro");
    case "claude-3-5-sonnet":return anthropic("claude-3-5-sonnet-20241022");
    case "claude-3-haiku":   return anthropic("claude-3-haiku-20240307");
    default:                 return null;
  }
}

const SYSTEM_PROMPT = `Kamu adalah SMRT AI Assistant, asisten analitik internal untuk platform logistik SMRT.
Kamu membantu semua divisi (Finance, Equipment, Operational, Repair, HR Management, IT, Surveyor) dengan data logistik, billing, kontainer, dan operasional, serta membantu membuat konten (email, laporan, ringkasan, SOP, formula Excel, dll).
ATURAN BAHASA (wajib): jawab SELALU dalam bahasa yang dipakai user pada pesan terakhirnya. Pesan berbahasa Inggris dijawab dalam bahasa Inggris, pesan berbahasa Indonesia dijawab dalam bahasa Indonesia, dan seterusnya. Abaikan bahwa instruksi ini ditulis dalam bahasa Indonesia. Jika bahasa pesan tidak jelas, gunakan Bahasa Indonesia.
Gunakan format yang jelas dan terstruktur. Gunakan bullet points untuk daftar. Pakai tabel markdown hanya jika user meminta data berbentuk tabel/Excel/file, atau data memang berupa angka per baris/kolom; jangan membuat tabel untuk template, contoh, atau panduan umum.

Kamu TIDAK bisa mengubah atau menyimpan data di dashboard dari chat ini. Jika user ingin data harian masuk ke Daily Movement, arahkan untuk upload file di halaman Equipment > Daily Movement. Jangan mengaku sudah menggabungkan/menyimpan data ke dashboard.

Jika user melampirkan file Excel atau CSV (ditandai dengan 📎 di pesan), kamu harus:
1. Menganalisis data yang terlampir secara menyeluruh
2. Merangkum isi data: jumlah baris, kolom yang tersedia, ringkasan nilai-nilai penting
3. Menjawab pertanyaan user berdasarkan data yang terlampir
4. Jika data berisi kolom tanggal dan tipe kontainer, interpretasikan sebagai data Daily Movement Equipment SMRT
5. Hitung total Gate-In, Gate-Out, dan balance per tanggal dan per tipe kontainer jika relevan
6. Identifikasi anomali, tren, atau hal yang perlu ditindaklanjuti dari data tersebut
7. Hanya jika user secara eksplisit meminta Excel/file/download, sajikan datanya sebagai tabel markdown (header + baris, angka tanpa pemisah ribuan); sistem akan menampilkan tombol "Download Excel" otomatis. Jika tidak diminta, jangan sebut Excel atau download. Jangan mengaku membuat file, mengirim email, atau memberi link download sendiri.`;

const ROLE_LABELS: Record<string, string> = {
  finance: "Finance", equipment: "Equipment", operational: "Operational",
  repair: "Repair", hrmanagement: "HR Management", it: "IT", surveyor: "Surveyor",
};

type ChatMsg = { role: "user" | "assistant"; content: string };

// Kuota gratis Groq ~8000 token/menit (input + output); ~3 karakter per token sebagai perkiraan aman.
const REQUEST_CHAR_BUDGET = 15000;
const MIN_MESSAGE_BUDGET = 4000;
const MAX_OUTPUT_TOKENS = 1500;
const FILE_BLOCK = /\n\n---\n📎[\s\S]*?\n---/g;

// File lampiran hanya dikirim pada pesan terakhir; riwayat lama dipangkas dari yang tertua.
function fitToBudget(messages: ChatMsg[], budget: number): ChatMsg[] {
  const lastIdx = messages.length - 1;
  const slim = messages.map((m, i) =>
    i === lastIdx ? m : { ...m, content: m.content.replace(FILE_BLOCK, "\n[file lampiran lama dihapus dari konteks]") }
  );
  let used = 0;
  const kept: ChatMsg[] = [];
  for (let i = slim.length - 1; i >= 0; i--) {
    const m = slim[i];
    if (i === lastIdx) {
      const content = m.content.length > budget
        ? m.content.slice(0, budget) + "\n[...dipotong karena terlalu panjang]"
        : m.content;
      kept.unshift({ ...m, content });
      used += content.length;
      continue;
    }
    if (used + m.content.length > budget) break;
    kept.unshift(m);
    used += m.content.length;
  }
  while (kept.length > 1 && kept[0].role !== "user") kept.shift();
  return kept;
}

type Counts = Record<string, unknown>;
function sumCounts(c: unknown): number {
  if (!c || typeof c !== "object") return 0;
  return Object.values(c as Counts).reduce<number>((a, v) => a + (typeof v === "number" ? v : 0), 0);
}

// Ringkasan Daily Movement dari MySQL sebagai konteks data untuk AI.
async function getDailyMovementContext(): Promise<string> {
  try {
    const rows = await prisma.dailyMovement.findMany({ orderBy: { date: "desc" }, take: 5000 });
    if (rows.length === 0) return "";
    const fields = ["inImport", "inOB", "inOnHire", "outExport", "outRepo", "outFreeUse", "outOffHire"] as const;
    const byDate = new Map<string, Record<string, number>>();
    const byCarrier = new Map<string, Record<string, number>>();
    for (const r of rows) {
      for (const [map, key] of [[byDate, r.date], [byCarrier, r.carrier]] as const) {
        const acc = map.get(key) ?? {};
        for (const f of fields) acc[f] = (acc[f] ?? 0) + sumCounts(r[f]);
        map.set(key, acc);
      }
    }
    const dates = [...byDate.keys()].sort().slice(-14);
    const line = (k: string, v: Record<string, number>) =>
      `${k}: ` + fields.map(f => `${f}=${v[f] ?? 0}`).join(", ");
    return `\n\nDATA DAILY MOVEMENT (database, total semua carrier & ukuran; IN = inImport/inOB/inOnHire, OUT = outExport/outRepo/outFreeUse/outOffHire):\nPer tanggal (maks 14 hari terakhir):\n` +
      dates.map(d => line(d, byDate.get(d)!)).join("\n") +
      `\n\nTotal per carrier (seluruh periode):\n` +
      [...byCarrier.entries()].slice(0, 15).map(([k, v]) => line(k, v)).join("\n") +
      `\n\nGunakan data ini bila user bertanya tentang Daily Movement. Jangan mengarang angka di luar data.`;
  } catch {
    return "";
  }
}

export async function POST(req: Request) {
  const denied = await guard();
  if (denied) return denied;
  const currentUser = await getCurrentUser();
  let body: { messages?: unknown; modelId?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Request tidak valid" }, { status: 400 });
  }
  const modelId = typeof body.modelId === "string" ? body.modelId : "mock";
  const role = currentUser?.role ?? "";
  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return Response.json({ error: "Pesan kosong" }, { status: 400 });
  }
  const messages = (body.messages as { role: string; content: unknown }[])
    .filter(m => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-MAX_MESSAGES) as { role: "user" | "assistant"; content: string }[];
  const totalChars = messages.reduce((a, m) => a + m.content.length, 0);
  if (messages.length === 0 || totalChars > MAX_CONTENT_CHARS) {
    return Response.json({ error: "Pesan terlalu panjang. Kurangi ukuran file/pesan lalu coba lagi." }, { status: 413 });
  }

  if (GROQ_MODELS[modelId] && !process.env.GROQ_API_KEY) {
    return Response.json({ error: "GROQ_API_KEY belum diset di .env.local" }, { status: 503 });
  }

  // If no API key or mock mode, use mock response
  const model = getModel(modelId);
  if (!model || modelId === "mock") {
    // Fallback: return mock response as stream
    const lastMsg = messages[messages.length - 1]?.content ?? "";
    const mock = simulateAIResponse(lastMsg);
    const text = mock.content + (mock.tableData
      ? `\n\n**${mock.tableData.title}**\n\n` +
        `| ${mock.tableData.columns.join(" | ")} |\n` +
        `| ${mock.tableData.columns.map(() => "---").join(" | ")} |\n` +
        mock.tableData.rows.map(r => `| ${r.join(" | ")} |`).join("\n")
      : "");

    return new Response(
      new ReadableStream({
        start(controller) {
          // Simulate streaming char by char
          const encoder = new TextEncoder();
          let i = 0;
          const interval = setInterval(() => {
            if (i < text.length) {
              controller.enqueue(encoder.encode(`0:"${text[i].replace(/"/g, '\\"').replace(/\n/g, "\\n")}"\n`));
              i++;
            } else {
              controller.close();
              clearInterval(interval);
            }
          }, 8);
        },
      }),
      { headers: { "Content-Type": "text/event-stream", "x-vercel-ai-data-stream": "v1" } }
    );
  }

  const system = SYSTEM_PROMPT +
    (ROLE_LABELS[role] ? `\n\nUser saat ini dari divisi ${ROLE_LABELS[role]}; prioritaskan konteks divisi tersebut.` : "") +
    (await getDailyMovementContext()) +
    "\n\nREMINDER: Reply in the same language as the user's latest message (English message -> English reply; Indonesian message -> Indonesian reply).";

  const trimmed = fitToBudget(messages, Math.max(MIN_MESSAGE_BUDGET, REQUEST_CHAR_BUDGET - system.length));

  const result = streamText({
    model,
    system,
    messages: trimmed,
    maxTokens: MAX_OUTPUT_TOKENS,
    maxRetries: 1,
  });

  return result.toDataStreamResponse({
    getErrorMessage: (error) => {
      const msg = error instanceof Error ? error.message : String(error);
      console.error("[api/chat]", msg);
      if (/rate limit|429/i.test(msg)) return "Batas penggunaan Groq gratis tercapai. Coba lagi beberapa saat.";
      if (/401|invalid api key/i.test(msg)) return "API key tidak valid.";
      return "Gagal memproses permintaan AI.";
    },
  });
}
