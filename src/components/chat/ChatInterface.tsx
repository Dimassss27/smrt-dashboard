"use client";

import { useRef, useEffect, useState, useCallback } from "react";
import { useChat } from "ai/react";
import {
  Send, Paperclip, Bot, ChevronDown, Check,
  Sparkles, StopCircle, Plus, Trash2,
  MessageSquare, Clock, ChevronLeft, ChevronRight,
  Zap, X, FileSpreadsheet, FileText, Image as ImageIcon,
} from "lucide-react";
import * as XLSX from "xlsx";
import { useApp } from "@/contexts/AppContext";
import { AI_MODELS, type AIModel } from "@/lib/ai-models";
import ChatBubble from "./ChatBubble";
import type { AttachedFile } from "@/types";

// ── Types ────────────────────────────────────────────────────
interface ChatSession {
  id: string;
  title: string;
  preview: string;
  model: string;
  date: string;
  messages: { role: string; content: string }[];
}

// ── Welcome ──────────────────────────────────────────────────
function getWelcome(role: string) {
  const map: Record<string, string> = {
    finance:      "Halo! Saya **SMRT AI Assistant** untuk divisi **Finance & Billing**.\n\nSaya dapat membantu analisis billing, invoice, dan prepayment.",
    equipment:    "Halo! Saya **SMRT AI Assistant** untuk divisi **Equipment & Depot**.\n\nSaya dapat membantu monitoring kontainer, gate activity, dan daily movement.",
    operational:  "Halo! Saya **SMRT AI Assistant** untuk **Management & Operations**.\n\nSaya dapat membantu executive summary dan KPI lintas divisi.",
    repair:       "Halo! Saya **SMRT AI Assistant** untuk divisi **Repair Operation**.",
    hrmanagement: "Halo! Saya **SMRT AI Assistant** untuk divisi **HR Management**.",
    it:           "Halo! Saya **SMRT AI Assistant** untuk divisi **IT**.",
    surveyor:     "Halo! Saya **SMRT AI Assistant** untuk divisi **Surveyor**.",
  };
  return map[role] ?? "Halo! Saya SMRT AI Assistant. Ada yang bisa saya bantu?";
}

function getGreeting(role: string) {
  const map: Record<string, { title: string; sub: string }> = {
    finance:      { title: "Selamat datang di SMRT AI",  sub: "Tanyakan tentang billing, invoice, atau prepayment." },
    equipment:    { title: "Selamat datang di SMRT AI",  sub: "Tanyakan tentang kontainer, gate activity, atau daily movement." },
    operational:  { title: "Selamat datang di SMRT AI",  sub: "Tanyakan tentang executive summary atau KPI operasional." },
    repair:       { title: "Selamat datang di SMRT AI",  sub: "Tanyakan tentang perbaikan kontainer dan peralatan." },
    hrmanagement: { title: "Selamat datang di SMRT AI",  sub: "Tanyakan tentang data karyawan dan manajemen HR." },
    it:           { title: "Selamat datang di SMRT AI",  sub: "Tanyakan tentang infrastruktur dan sistem IT." },
    surveyor:     { title: "Selamat datang di SMRT AI",  sub: "Tanyakan tentang aktivitas survey dan laporan." },
  };
  return map[role] ?? { title: "Selamat datang di SMRT AI", sub: "Ada yang bisa saya bantu?" };
}

// ── Quick suggestions per role ────────────────────────────────
const QUICK_SUGGESTIONS: Record<string, string[]> = {
  finance:      ["Rekap billing minggu ini", "Cek prepayment pending", "Invoice jatuh tempo"],
  equipment:    ["Status kontainer hari ini", "Log gate-in & gate-out", "Stok kontainer tersedia"],
  operational:  ["Executive summary bulan ini", "Overview KPI semua divisi", "Performa klien principal"],
  repair:       ["Status perbaikan kontainer", "Laporan kerusakan terbaru"],
  hrmanagement: ["Ringkasan data karyawan", "Laporan absensi"],
  it:           ["Status sistem", "Laporan infrastruktur"],
  surveyor:     ["Laporan survey terbaru", "Aktivitas surveyor"],
};

// ── Model Selector ────────────────────────────────────────────
function ModelSelector({ selected, onSelect, upward = false }: {
  selected: AIModel;
  onSelect: (m: AIModel) => void;
  upward?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({});
  const btnRef = useRef<HTMLButtonElement>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const handleOpen = () => {
    if (!open && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      const dropH = 320; // approx dropdown height
      const spaceAbove = rect.top;
      const spaceBelow = window.innerHeight - rect.bottom;
      const goUp = upward || spaceBelow < dropH;

      setDropdownStyle(
        goUp
          ? { position: "fixed", bottom: window.innerHeight - rect.top + 4, left: rect.left, width: 288, zIndex: 9999 }
          : { position: "fixed", top: rect.bottom + 4, left: rect.left, width: 288, zIndex: 9999 }
      );
    }
    setOpen(o => !o);
  };

  const groups = [
    { label: "Groq (Gratis)", models: AI_MODELS.filter(m => m.provider === "groq") },
  { label: "Simulasi",  models: AI_MODELS.filter(m => m.provider === "mock") },
    { label: "OpenAI",    models: AI_MODELS.filter(m => m.provider === "openai") },
    { label: "Google",    models: AI_MODELS.filter(m => m.provider === "google") },
    { label: "Anthropic", models: AI_MODELS.filter(m => m.provider === "anthropic") },
  ];

  return (
    <div ref={ref} className="relative">
      <button
        ref={btnRef}
        onClick={handleOpen}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 transition-colors text-sm"
      >
        <span className="font-medium text-gray-700 max-w-[100px] truncate">{selected.name}</span>
        <ChevronDown size={13} className={`text-gray-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div
          style={dropdownStyle}
          className="bg-white rounded-2xl shadow-2xl border border-gray-100 overflow-hidden overflow-y-auto max-h-80"
        >
          {groups.map(group => (
            <div key={group.label}>
              <p className="px-4 py-2 text-[10px] font-semibold text-gray-400 uppercase tracking-widest bg-gray-50 border-b border-gray-100 sticky top-0">
                {group.label}
              </p>
              {group.models.map(model => (
                <button
                  key={model.id}
                  onClick={() => { onSelect(model); setOpen(false); }}
                  className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 transition-colors text-left"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-800">{model.name}</p>
                    <p className="text-xs text-gray-400 truncate">{model.description}</p>
                  </div>
                  {selected.id === model.id && <Check size={14} className="text-[#1a3353] flex-shrink-0" />}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── History Panel ─────────────────────────────────────────────
function HistoryPanel({
  sessions, activeId, onSelect, onNew, onDelete, collapsed, onToggle,
}: {
  sessions: ChatSession[];
  activeId: string | null;
  onSelect: (s: ChatSession) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const groups: { label: string; items: ChatSession[] }[] = [];
  const today = new Date().toDateString();
  const todaySessions = sessions.filter(s => new Date(s.date).toDateString() === today);
  const olderSessions = sessions.filter(s => new Date(s.date).toDateString() !== today);
  if (todaySessions.length) groups.push({ label: "Hari ini", items: todaySessions });
  if (olderSessions.length) groups.push({ label: "Sebelumnya", items: olderSessions });

  return (
    <div
      className={`flex flex-col bg-[#f4f6f9] border-r border-gray-200 flex-shrink-0 transition-all duration-300 ease-in-out ${collapsed ? "w-12" : "w-56"}`}
    >
      {/* Header */}
      <div className={`flex items-center h-14 px-3 border-b border-gray-200 flex-shrink-0 ${collapsed ? "justify-center" : "justify-between"}`}>
        {!collapsed && (
          <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Riwayat</span>
        )}
        <div className="flex items-center gap-1">
          {!collapsed && (
            <button
              onClick={onNew}
              className="w-7 h-7 rounded-lg hover:bg-gray-200 flex items-center justify-center text-gray-500 hover:text-[#1a3353] transition-colors"
              title="Chat baru"
            >
              <Plus size={15} />
            </button>
          )}
          <button
            onClick={onToggle}
            className="w-7 h-7 rounded-lg hover:bg-gray-200 flex items-center justify-center text-gray-400 hover:text-gray-600 transition-colors"
            title={collapsed ? "Perluas" : "Ciutkan"}
          >
            {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          </button>
        </div>
      </div>

      {/* New chat button — collapsed mode */}
      {collapsed && (
        <div className="px-2 py-2">
          <button
            onClick={onNew}
            className="w-full h-8 rounded-lg hover:bg-gray-200 flex items-center justify-center text-gray-500 hover:text-[#1a3353] transition-colors"
            title="Chat baru"
          >
            <Plus size={15} />
          </button>
        </div>
      )}

      {/* Sessions list */}
      {!collapsed && (
        <div className="flex-1 overflow-y-auto py-2">
          {sessions.length === 0 && (
            <div className="px-4 py-8 text-center">
              <MessageSquare size={24} className="text-gray-300 mx-auto mb-2" />
              <p className="text-xs text-gray-400">Belum ada riwayat chat</p>
            </div>
          )}
          {groups.map(group => (
            <div key={group.label} className="mb-3">
              <p className="px-4 py-1 text-[10px] font-semibold text-gray-400 uppercase tracking-wider">
                {group.label}
              </p>
              {group.items.map(session => (
                <div key={session.id} className="group relative mx-2">
                  <button
                    onClick={() => onSelect(session)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl transition-colors ${
                      activeId === session.id
                        ? "bg-white border border-gray-200 shadow-sm"
                        : "hover:bg-gray-200/70"
                    }`}
                  >
                    <p className="text-xs font-medium text-gray-700 truncate pr-5">{session.title}</p>
                    <p className="text-[10px] text-gray-400 truncate mt-0.5">{session.preview}</p>
                    <div className="flex items-center gap-1 mt-1">
                      <span className="text-[9px] text-gray-300">{[AI_MODELS.find(m => m.id === session.model)?.provider ?? "mock"]}</span>
                      <Clock size={8} className="text-gray-300" />
                      <span className="text-[9px] text-gray-300">{new Date(session.date).toLocaleDateString("id-ID", { day: "numeric", month: "short" })}</span>
                    </div>
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); onDelete(session.id); }}
                    className="absolute right-2 top-2.5 opacity-0 group-hover:opacity-100 w-5 h-5 rounded flex items-center justify-center text-gray-400 hover:text-red-500 hover:bg-red-50 transition-all"
                  >
                    <Trash2 size={10} />
                  </button>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Collapsed: session dots */}
      {collapsed && sessions.length > 0 && (
        <div className="flex-1 overflow-y-auto py-1 px-2 space-y-1">
          {sessions.slice(0, 8).map(s => (
            <button
              key={s.id}
              onClick={() => onSelect(s)}
              title={s.title}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors text-xs font-bold ${
                activeId === s.id ? "bg-[#1a3353] text-white" : "bg-gray-200 text-gray-500 hover:bg-gray-300"
              }`}
            >
              {s.title.charAt(0).toUpperCase()}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── File parsing helper ───────────────────────────────────────
function parseAttachedFile(file: File): Promise<AttachedFile> {
  return new Promise((resolve, reject) => {
    const isExcel = /\.(xlsx|xls)$/i.test(file.name);
    const isCsv   = /\.csv$/i.test(file.name);
    const isImage = /\.(png|jpg|jpeg|gif|webp)$/i.test(file.name);

    if (isImage) {
      resolve({
        name: file.name,
        type: "other",
        rows: [],
        preview: `[Gambar: ${file.name}]`,
      });
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file"));

    if (isExcel || isCsv) {
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target!.result as ArrayBuffer);
          const wb = XLSX.read(data, { type: "array" });
          const ws = wb.Sheets[wb.SheetNames[0]];
          // raw:false memakai format tampilan Excel, sehingga tanggal/jam terbaca benar
          const rows = XLSX.utils.sheet_to_json<Record<string, string | number | null>>(ws, { defval: null, raw: false });

          const previewRows = rows.slice(0, 5);
          const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
          const preview = [
            `File: ${file.name} (${rows.length} baris, ${headers.length} kolom)`,
            `Kolom: ${headers.join(", ")}`,
            "",
            ...previewRows.map((r, i) =>
              `Baris ${i + 1}: ${headers.map(h => `${h}=${r[h] ?? ""}`).join(" | ")}`
            ),
            rows.length > 5 ? `... dan ${rows.length - 5} baris lainnya` : "",
          ].filter(Boolean).join("\n");

          resolve({ name: file.name, type: isExcel ? "excel" : "csv", rows, preview });
        } catch {
          reject(new Error("Gagal memproses file Excel/CSV"));
        }
      };
      reader.readAsArrayBuffer(file);
    } else {
      // Plain text / other
      reader.onload = (e) => {
        const text = String(e.target!.result ?? "").slice(0, 4000);
        resolve({
          name: file.name,
          type: "other",
          rows: [],
          preview: `File: ${file.name}\n\n${text}`,
        });
      };
      reader.readAsText(file);
    }
  });
}

// ── Main ChatInterface ────────────────────────────────────────
export default function ChatInterface() {
  const { user } = useApp();
  const [selectedModel, setSelectedModel] = useState<AIModel>(AI_MODELS[0]);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);
  // Riwayat dimiliki per divisi/role: id login demo berubah tiap login sehingga tidak stabil
  const ownerId = user ? `role-${user.role}` : null;
  const lastSavedRef = useRef<string>("");

  // Muat riwayat dari MySQL (bertahan walau server direstart / browser dibersihkan)
  useEffect(() => {
    if (!ownerId) return;
    let cancelled = false;
    setHistoryError(null);
    fetch(`/api/chat-sessions?userId=${encodeURIComponent(ownerId)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Gagal memuat riwayat");
        if (!cancelled) setSessions(Array.isArray(data.sessions) ? data.sessions : []);
      })
      .catch((err) => {
        if (!cancelled) setHistoryError(err instanceof Error ? err.message : "Gagal memuat riwayat");
      });
    return () => { cancelled = true; };
  }, [ownerId]);

  const persistSession = useCallback((session: ChatSession) => {
    if (!ownerId) return;
    fetch("/api/chat-sessions", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: ownerId,
        session: { id: session.id, title: session.title, preview: session.preview, model: session.model, messages: session.messages },
      }),
    })
      .then((res) => { if (!res.ok) throw new Error(); setHistoryError(null); })
      .catch(() => setHistoryError("Riwayat belum tersimpan ke database"));
  }, [ownerId]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);
  const [historyCollapsed, setHistoryCollapsed] = useState(false);
  const [attachedFiles, setAttachedFiles] = useState<AttachedFile[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const greeting = user ? getGreeting(user.role) : { title: "Selamat datang", sub: "" };
  const suggestions = user ? (QUICK_SUGGESTIONS[user.role] ?? []) : [];

  const {
    messages, input, handleInputChange, handleSubmit,
    isLoading, stop, setMessages, setInput,
  } = useChat({
    api: "/api/chat",
    body: { modelId: selectedModel.id, role: user?.role },
  });

  const hasMessages = messages.length > 0;

  // Save to session once streaming finishes (not per token, to avoid update-depth overflow)
  useEffect(() => {
    if (isLoading || messages.length === 0) return;
    const firstUserMsg = messages.find(m => m.role === "user");
    if (!firstUserMsg) return;

    const title = firstUserMsg.content.slice(0, 40) + (firstUserMsg.content.length > 40 ? "..." : "");
    const lastMsg = messages[messages.length - 1];
    const preview = lastMsg.content.slice(0, 60);

    const msgs = messages.map(m => ({ role: m.role, content: m.content }));
    let sessionId = activeSessionIdRef.current;
    const isNew = !sessionId;
    if (!sessionId) {
      sessionId = `session-${Date.now()}`;
      activeSessionIdRef.current = sessionId;
      setActiveSessionId(sessionId);
    }
    const id = sessionId;

    // Lewati simpan ulang bila isi tidak berubah (mis. baru membuka sesi dari riwayat)
    const signature = `${id}:${msgs.length}:${lastMsg.content.length}`;
    if (signature === lastSavedRef.current) return;
    lastSavedRef.current = signature;

    const existing = sessions.find(s => s.id === id);
    const session: ChatSession = {
      id, title, preview,
      model: existing?.model ?? selectedModel.id,
      date: existing?.date ?? new Date().toISOString(),
      messages: msgs,
    };
    setSessions(prev => isNew ? [session, ...prev] : prev.map(s => s.id === id ? session : s));
    persistSession(session);
  }, [messages, isLoading]);

  const handleNewChat = useCallback(() => {
    setMessages([]);
    activeSessionIdRef.current = null;
    setActiveSessionId(null);
    setInput("");
    setAttachedFiles([]);
    setFileError(null);
    if (textareaRef.current) textareaRef.current.style.height = "auto";
  }, [setMessages, setInput]);

  const handleAttachFile = async (file: File) => {
    setFileError(null);
    const MAX_MB = 5;
    if (file.size > MAX_MB * 1024 * 1024) {
      setFileError(`File terlalu besar (maks ${MAX_MB}MB)`);
      return;
    }
    try {
      const parsed = await parseAttachedFile(file);
      setAttachedFiles(prev => [...prev, parsed]);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : "Gagal memproses file");
    }
  };

  const handleRemoveFile = (idx: number) => {
    setAttachedFiles(prev => prev.filter((_, i) => i !== idx));
  };

  /** Build enriched message content including any attached file data */
  const buildMessageContent = () => {
    if (attachedFiles.length === 0) return input;
    const MAX_FILE_CHARS = 20000; // ~20KB cap per message to avoid API payload limits
    let remaining = MAX_FILE_CHARS;
    const fileSections = attachedFiles.map(f => {
      if (f.rows.length > 0) {
        const headers = Object.keys(f.rows[0]);
        // Dynamically cap row count based on remaining character budget
        const rowBudget = Math.max(remaining - 500, 0);
        const avgRowLen = headers.join(" | ").length + 10;
        const maxRows = Math.min(20, Math.floor(rowBudget / avgRowLen));
        const tableRows = f.rows.slice(0, maxRows).map(r =>
          `| ${headers.map(h => String(r[h] ?? "")).join(" | ")} |`
        );
        const table = [
          `| ${headers.join(" | ")} |`,
          `| ${headers.map(() => "---").join(" | ")} |`,
          ...tableRows,
          f.rows.length > maxRows ? `*(dan ${f.rows.length - maxRows} baris lainnya)*` : "",
        ].filter(Boolean).join("\n");
        const section = `\n\n---\n📎 **File terlampir: ${f.name}** (${f.rows.length} baris, menampilkan ${maxRows})\n\n${table}\n---`;
        remaining = Math.max(remaining - section.length, 0);
        return section;
      }
      const section = `\n\n---\n📎 **File terlampir: ${f.name}**\n\n${f.preview}\n---`;
      remaining = Math.max(remaining - section.length, 0);
      return section;
    });
    return input + fileSections.join("");
  };

  const handleSubmitWithFiles = (e: React.FormEvent) => {
    e.preventDefault();
    const content = buildMessageContent();
    if (!content.trim() && attachedFiles.length === 0) return;
    if (isLoading) return;

    if (attachedFiles.length > 0) {
      // Inject full content then clear files
      setInput(content);
      setAttachedFiles([]);
      setTimeout(() => {
        textareaRef.current?.closest("form")?.requestSubmit();
        setInput("");
        if (textareaRef.current) textareaRef.current.style.height = "auto";
      }, 0);
    } else {
      handleSubmit(e);
    }
  };

  const handleSelectSession = (session: ChatSession) => {
    activeSessionIdRef.current = session.id;
    setActiveSessionId(session.id);
    const model = AI_MODELS.find(m => m.id === session.model) ?? AI_MODELS[0];
    setSelectedModel(model);
    setMessages(session.messages.map((m, i) => ({ id: `msg-${i}`, role: m.role as "user" | "assistant", content: m.content })));
  };

  const handleDeleteSession = (id: string) => {
    setSessions(prev => prev.filter(s => s.id !== id));
    if (ownerId) {
      fetch(`/api/chat-sessions?userId=${encodeURIComponent(ownerId)}&id=${encodeURIComponent(id)}`, { method: "DELETE" })
        .then((res) => { if (!res.ok) throw new Error(); })
        .catch(() => setHistoryError("Gagal menghapus riwayat dari database"));
    }
    if (activeSessionId === id) handleNewChat();
  };

  const handleModelChange = (model: AIModel) => {
    setSelectedModel(model);
  };

  // Auto-scroll
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Auto-resize textarea
  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    handleInputChange(e);
    const ta = e.target;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 160) + "px";
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      const content = buildMessageContent();
      if ((content.trim() || attachedFiles.length > 0) && !isLoading) {
        handleSubmitWithFiles(e as unknown as React.FormEvent);
      }
    }
  };

  const handleSuggestion = (text: string) => {
    setInput(text);
    setTimeout(() => {
      textareaRef.current?.closest("form")?.requestSubmit();
    }, 50);
  };

  return (
    <div className="flex h-full overflow-hidden bg-white">

      {/* ── History Panel ── */}
      <HistoryPanel
        sessions={sessions}
        activeId={activeSessionId}
        onSelect={handleSelectSession}
        onNew={handleNewChat}
        onDelete={handleDeleteSession}
        collapsed={historyCollapsed}
        onToggle={() => setHistoryCollapsed(o => !o)}
      />

      {/* ── Main Chat Area ── */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">

        {/* Top bar — just logo + new chat button */}
        {historyError && (
          <div className="px-5 py-2 text-xs bg-amber-50 text-amber-700 border-b border-amber-100">{historyError}</div>
        )}
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100 flex-shrink-0 bg-white">
          <div className="flex items-center gap-2">
            <span className="text-m font-bold text-[#1a3353]">SMRT AI</span>
          </div>
          <button
            onClick={handleNewChat}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 transition-colors text-sm text-gray-600"
          >
            <Plus size={14} />
            <span className="hidden sm:inline">Baru</span>
          </button>
        </div>

        {/* Chat body */}
        <div className="flex-1 overflow-y-auto">
          {!hasMessages ? (
            /* ── Welcome screen ── */
            <div className="flex flex-col items-center justify-center h-full px-6 pb-32">
              <h1 className="text-2xl md:text-3xl font-bold text-[#1a3353] text-center mb-2">
                {user?.name?.split(" ")[0] && (
                  <span className="block text-lg font-normal text-gray-400 mb-1">
                    Halo, {user.name.split(" ")[0]}!
                  </span>
                )}
                {greeting.title}
              </h1>
              <p className="text-gray-400 text-center text-sm mb-8 max-w-md">
                {greeting.sub}
              </p>

              {/* Quick suggestion chips */}
              {suggestions.length > 0 && (
                <div className="flex flex-wrap gap-2 justify-center max-w-lg">
                  {suggestions.map((s) => (
                    <button
                      key={s}
                      onClick={() => handleSuggestion(s)}
                      className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-gray-200 bg-white hover:border-[#1a3353] hover:bg-[#f0f4f8] transition-all text-sm text-gray-600 hover:text-[#1a3353] shadow-sm"
                    >
                      <MessageSquare size={13} className="text-gray-400" />
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* ── Messages ── */
            <div className="py-4 space-y-1 max-w-3xl mx-auto w-full">
              {messages.map((msg, idx) => {
                const prevUser = msg.role === "assistant"
                  ? [...messages.slice(0, idx)].reverse().find(m => m.role === "user")
                  : undefined;
                const allowExcel = !!prevUser && /excel|xlsx|laporan|report|download|unduh|spreadsheet/i.test(prevUser.content);
                return (
                <ChatBubble
                  key={msg.id}
                  allowExcel={allowExcel}
                  message={{
                    id: msg.id,
                    role: msg.role as "user" | "assistant",
                    content: msg.content,
                    timestamp: new Date(),
                  }}
                />
                );
              })}

              {isLoading && messages[messages.length - 1]?.role === "user" && (
                <div className="flex gap-3 px-4 py-2">
                  <div className="w-8 h-8 rounded-xl bg-[#1a3353] flex items-center justify-center flex-shrink-0">
                    <Sparkles size={14} className="text-white animate-pulse" />
                  </div>
                  <div className="bg-white border border-gray-200 rounded-2xl rounded-tl-sm px-4 py-3 inline-flex items-center gap-2 shadow-sm">
                    <span className="text-xs text-gray-400">{selectedModel.name} sedang berpikir</span>
                    <span className="flex gap-1">
                      {[0, 1, 2].map((i) => (
                        <span key={i} className="w-1.5 h-1.5 rounded-full bg-[#1a3353]/50 animate-bounce"
                          style={{ animationDelay: `${i * 150}ms` }} />
                      ))}
                    </span>
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>
          )}
        </div>

        {/* ── Input bar ── */}
        <div className={`flex-shrink-0 px-4 pb-4 ${!hasMessages ? "absolute bottom-0 left-0 right-0 md:relative" : ""}`}>
          <div className="max-w-3xl mx-auto">
            <form onSubmit={handleSubmitWithFiles}>
              <div className="bg-white border-2 border-gray-200 rounded-2xl shadow-sm focus-within:border-[#1a3353] transition-colors overflow-hidden">

                {/* Attached files preview */}
                {attachedFiles.length > 0 && (
                  <div className="px-4 pt-3 flex flex-wrap gap-2">
                    {attachedFiles.map((f, i) => (
                      <div key={i} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#f0f4f8] border border-[#d0daea] text-xs text-[#1a3353] max-w-[200px]">
                        {f.type === "excel" || f.type === "csv"
                          ? <FileSpreadsheet size={12} className="flex-shrink-0 text-green-600" />
                          : f.name.match(/\.(png|jpg|jpeg|gif|webp)$/i)
                          ? <ImageIcon size={12} className="flex-shrink-0 text-blue-500" />
                          : <FileText size={12} className="flex-shrink-0 text-gray-500" />
                        }
                        <span className="truncate">{f.name}</span>
                        {f.rows.length > 0 && (
                          <span className="text-gray-400 flex-shrink-0">({f.rows.length})</span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveFile(i)}
                          className="ml-0.5 text-gray-400 hover:text-red-500 transition-colors flex-shrink-0"
                        >
                          <X size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* File error */}
                {fileError && (
                  <div className="px-4 pt-2">
                    <p className="text-xs text-red-500">{fileError}</p>
                  </div>
                )}

                {/* Textarea */}
                <div className="flex items-end gap-2 px-4 pt-3 pb-2">
                  <textarea
                    ref={textareaRef}
                    value={input}
                    onChange={handleChange}
                    onKeyDown={handleKeyDown}
                    rows={1}
                    placeholder={attachedFiles.length > 0 ? "Tambahkan pertanyaan tentang file ini..." : `Tanya ${selectedModel.name}...`}
                    disabled={isLoading}
                    className="flex-1 bg-transparent text-sm text-gray-800 placeholder-gray-400 resize-none outline-none leading-relaxed min-h-[22px]"
                    style={{ maxHeight: "160px" }}
                  />
                </div>

                {/* Bottom toolbar */}
                <div className="flex items-center justify-between px-3 pb-3">
                  <div className="flex items-center gap-1.5">
                    {/* Real file attach button */}
                    <button
                      type="button"
                      className="w-8 h-8 rounded-xl hover:bg-gray-100 flex items-center justify-center text-gray-400 hover:text-[#1a3353] transition-colors"
                      onClick={() => { setFileError(null); fileInputRef.current?.click(); }}
                      title="Lampirkan file Excel/CSV"
                    >
                      <Paperclip size={15} />
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".xlsx,.xls,.csv,.txt,.pdf,.png,.jpg,.jpeg"
                      multiple
                      className="hidden"
                      onChange={async e => {
                        const files = Array.from(e.target.files ?? []);
                        for (const f of files) await handleAttachFile(f);
                        e.target.value = "";
                      }}
                    />
                    <ModelSelector selected={selectedModel} onSelect={handleModelChange} upward />
                  </div>

                  <div className="flex items-center gap-2">
                    {isLoading ? (
                      <button
                        type="button"
                        onClick={stop}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-500 text-xs font-medium transition-colors"
                      >
                        <StopCircle size={14} /> Stop
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={!input.trim() && attachedFiles.length === 0}
                        className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all
                          ${(input.trim() || attachedFiles.length > 0)
                            ? "bg-[#1a3353] hover:bg-[#152a44] text-white shadow-sm"
                            : "bg-gray-100 text-gray-300 cursor-not-allowed"
                          }`}
                      >
                        <Send size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </form>
            <p className="hidden sm:block text-center text-[10px] text-gray-300 mt-2">
              <kbd className="bg-gray-100 border border-gray-200 px-1 rounded">Enter</kbd> kirim ·{" "}
              <kbd className="bg-gray-100 border border-gray-200 px-1 rounded">Shift+Enter</kbd> baris baru ·{" "}
              <Paperclip size={9} className="inline" /> Excel/CSV otomatis dianalisis AI
            </p>
          </div>
        </div>

      </div>
    </div>
  );
}
