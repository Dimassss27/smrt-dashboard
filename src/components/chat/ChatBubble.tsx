"use client";

import { Bot, User, Download } from "lucide-react";
import * as XLSX from "xlsx";
import DataTable from "@/components/shared/DataTable";
import type { ChatMessage } from "@/types";

type MdTable = { header: string[]; rows: string[][] };

const splitRow = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim().replace(/\*\*/g, "").replace(/<br\s*\/?>/gi, "\n"));
const isSeparator = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);

function extractTables(text: string): MdTable[] {
  const lines = text.split("\n");
  const tables: MdTable[] = [];
  for (let i = 0; i < lines.length - 1; i++) {
    if (lines[i].includes("|") && isSeparator(lines[i + 1])) {
      const header = splitRow(lines[i]);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].includes("|")) rows.push(splitRow(lines[j++]));
      tables.push({ header, rows });
      i = j;
    }
  }
  return tables;
}

function downloadExcel(tables: MdTable[]) {
  const wb = XLSX.utils.book_new();
  tables.forEach((t, i) => {
    const toValue = (c: string) => (c !== "" && /^-?\d+([.,]\d+)?$/.test(c) ? Number(c.replace(",", ".")) : c);
    const ws = XLSX.utils.aoa_to_sheet([t.header, ...t.rows.map(r => r.map(toValue))]);
    ws["!cols"] = t.header.map((h, c) => ({ wch: Math.min(40, Math.max(h.length, ...t.rows.map(r => (r[c] ?? "").length)) + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, `Tabel ${i + 1}`);
  });
  XLSX.writeFile(wb, `SMRT-AI-Laporan-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

function parseMarkdown(text: string): React.ReactNode[] {
  const lines = text.split("\n");
  const elements: React.ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.includes("|") && i + 1 < lines.length && isSeparator(lines[i + 1])) {
      const header = splitRow(line);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].includes("|")) rows.push(splitRow(lines[j++]));
      elements.push(
        <div key={i} className="overflow-x-auto my-2">
          <table className="text-xs border-collapse">
            <thead><tr>{header.map((h, c) => <th key={c} className="border border-gray-200 bg-gray-50 px-2 py-1 text-left font-semibold">{h}</th>)}</tr></thead>
            <tbody>{rows.map((r, ri) => <tr key={ri}>{r.map((c, ci) => <td key={ci} className="border border-gray-200 px-2 py-1 whitespace-pre-line">{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      );
      i = j - 1;
      continue;
    }
    if (line === "") { elements.push(<br key={i} />); continue; }
    const heading = line.match(/^\s*#{1,6}\s+(.*)$/);
    if (heading) {
      elements.push(<p key={i} className="font-semibold text-[#1a3353] mt-2">{heading[1].replace(/\*\*/g, "")}</p>);
      continue;
    }
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    const rendered = parts.map((part, j) =>
      part.startsWith("**") && part.endsWith("**")
        ? <strong key={j} className="font-semibold text-[#1a3353]">{part.slice(2, -2)}</strong>
        : part
    );
    if (line.trim().startsWith("- ") || line.trim().startsWith("• ")) {
      elements.push(
        <div key={i} className="flex items-start gap-1.5 ml-2">
          <span className="mt-2 w-1 h-1 rounded-full bg-gray-400 flex-shrink-0" />
          <span>{rendered}</span>
        </div>
      );
    } else {
      elements.push(<p key={i}>{rendered}</p>);
    }
  }
  return elements;
}

export default function ChatBubble({ message, allowExcel = false }: { message: ChatMessage; allowExcel?: boolean }) {
  const isUser = message.role === "user";
  const excelTables = !allowExcel || isUser || message.isLoading ? [] : extractTables(message.content);

  if (isUser) {
    const attachMarker = message.content.indexOf("\n\n---\n📎");
    const userText = attachMarker >= 0 ? message.content.slice(0, attachMarker) : message.content;
    const fileNames = [...message.content.matchAll(/📎 \*\*File terlampir: (.+?)\*\*/g)].map(m => m[1]);
    return (
      <div className="flex justify-end gap-3 px-4 py-2">
        <div className="max-w-[75%] md:max-w-[65%]">
          <div className="bg-[#1a3353] text-white rounded-2xl rounded-tr-sm px-4 py-3 text-sm leading-relaxed shadow-sm">
            {fileNames.map((n, i) => (
              <div key={i} className="mb-2 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/15 text-xs max-w-full">
                <span>📎</span><span className="truncate">{n}</span>
              </div>
            ))}
            {userText && <div className="whitespace-pre-wrap">{userText}</div>}
          </div>
          <p className="text-right text-[10px] text-gray-400 mt-1 mr-1">
            {message.timestamp.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}
          </p>
        </div>
        <div className="w-8 h-8 rounded-xl bg-[#eef2f7] border border-gray-200 flex items-center justify-center flex-shrink-0 mt-1">
          <User size={14} className="text-[#1a3353]" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-3 px-4 py-2">
      <div className="w-8 h-8 rounded-xl bg-[#1a3353] flex items-center justify-center flex-shrink-0 mt-1 shadow-sm">
        <Bot size={14} className="text-white" />
      </div>
      <div className="flex-1 min-w-0 max-w-[85%] md:max-w-[75%]">
        {message.isLoading ? (
          <div className="bg-white border border-gray-200 rounded-2xl rounded-tl-sm px-4 py-3 inline-flex items-center gap-2 shadow-sm">
            <span className="text-xs text-gray-400">SMRT AI sedang menganalisis</span>
            <span className="flex gap-1">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="w-1.5 h-1.5 rounded-full bg-[#1a3353]/50 animate-bounce"
                  style={{ animationDelay: `${i * 150}ms` }}
                />
              ))}
            </span>
          </div>
        ) : (
          <>
            <div className="bg-white border border-gray-200 rounded-2xl rounded-tl-sm px-4 py-3 text-sm text-gray-700 leading-relaxed space-y-1 shadow-sm">
              {parseMarkdown(message.content)}
            </div>
            {excelTables.length > 0 && (
              <button
                onClick={() => downloadExcel(excelTables)}
                className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-600 hover:bg-green-700 text-white text-xs font-medium transition-colors"
              >
                <Download size={12} /> Download Excel ({excelTables.length} tabel)
              </button>
            )}
            {message.tableData && (
              <div className="mt-2 w-full overflow-hidden">
                <DataTable data={message.tableData} />
              </div>
            )}
            <p className="text-[10px] text-gray-400 mt-1 ml-1">
              SMRT AI · {message.timestamp.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
