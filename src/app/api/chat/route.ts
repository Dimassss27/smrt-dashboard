import { streamText } from "ai";
import { openai } from "@ai-sdk/openai";
import { google } from "@ai-sdk/google";
import { anthropic } from "@ai-sdk/anthropic";
import { simulateAIResponse } from "@/lib/mock-data/ai-responses";

// ── Model registry ────────────────────────────────────────────
function getModel(modelId: string) {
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
Kamu membantu divisi Finance, Equipment, dan Operational dengan data logistik, billing, kontainer, dan operasional.
Jawab dalam Bahasa Indonesia kecuali user bertanya dalam bahasa lain.
Gunakan format yang jelas dan terstruktur. Jika relevan, gunakan bullet points atau tabel markdown.

Jika user melampirkan file Excel atau CSV (ditandai dengan 📎 di pesan), kamu harus:
1. Menganalisis data yang terlampir secara menyeluruh
2. Merangkum isi data: jumlah baris, kolom yang tersedia, ringkasan nilai-nilai penting
3. Menjawab pertanyaan user berdasarkan data yang terlampir
4. Jika data berisi kolom tanggal dan tipe kontainer, interpretasikan sebagai data Daily Movement Equipment SMRT
5. Hitung total Gate-In, Gate-Out, dan balance per tanggal dan per tipe kontainer jika relevan
6. Identifikasi anomali, tren, atau hal yang perlu ditindaklanjuti dari data tersebut`;

export async function POST(req: Request) {
  const { messages, modelId } = await req.json();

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

  const result = streamText({
    model,
    system: SYSTEM_PROMPT,
    messages,
  });

  return result.toDataStreamResponse();
}
