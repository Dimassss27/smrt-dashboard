"use client";

import { Bot, User } from "lucide-react";
import DataTable from "@/components/shared/DataTable";
import type { ChatMessage } from "@/types";

function parseMarkdown(text: string): React.ReactNode[] {
  const lines = text.split("\n");
  const elements: React.ReactNode[] = [];
  lines.forEach((line, i) => {
    if (line === "") { elements.push(<br key={i} />); return; }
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
  });
  return elements;
}

export default function ChatBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";

  if (isUser) {
    return (
      <div className="flex justify-end gap-3 px-4 py-2">
        <div className="max-w-[75%] md:max-w-[65%]">
          <div className="bg-[#1a3353] text-white rounded-2xl rounded-tr-sm px-4 py-3 text-sm leading-relaxed shadow-sm">
            {message.content}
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
