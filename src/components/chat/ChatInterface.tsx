"use client";

import { useRef, useEffect, useState, useCallback } from "react";
import { useChat } from "ai/react";
import {
  Send, Paperclip, Bot, ChevronDown, Check,
  Sparkles, StopCircle, Plus, Trash2,
  MessageSquare, Clock, ChevronLeft, ChevronRight,
  Zap,
} from "lucide-react";
import { useApp } from "@/contexts/AppContext";
import { AI_MODELS, type AIModel } from "@/lib/ai-models";
import ChatBubble from "./ChatBubble";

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

// ── Main ChatInterface ────────────────────────────────────────
export default function ChatInterface() {
  const { user } = useApp();
  const [selectedModel, setSelectedModel] = useState<AIModel>(AI_MODELS[0]);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [historyCollapsed, setHistoryCollapsed] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const greeting = user ? getGreeting(user.role) : { title: "Selamat datang", sub: "" };
  const suggestions = user ? (QUICK_SUGGESTIONS[user.role] ?? []) : [];

  const {
    messages, input, handleInputChange, handleSubmit,
    isLoading, stop, setMessages, setInput,
  } = useChat({
    api: "/api/chat",
    body: { modelId: selectedModel.id },
  });

  const hasMessages = messages.length > 0;

  // Save to session on new message
  useEffect(() => {
    if (messages.length === 0) return;
    const firstUserMsg = messages.find(m => m.role === "user");
    if (!firstUserMsg) return;

    const title = firstUserMsg.content.slice(0, 40) + (firstUserMsg.content.length > 40 ? "..." : "");
    const lastMsg = messages[messages.length - 1];
    const preview = lastMsg.content.slice(0, 60);

    setSessions(prev => {
      if (activeSessionId) {
        return prev.map(s => s.id === activeSessionId
          ? { ...s, title, preview, messages: messages.map(m => ({ role: m.role, content: m.content })) }
          : s
        );
      } else {
        const newId = `session-${Date.now()}`;
        setActiveSessionId(newId);
        return [{
          id: newId, title, preview,
          model: selectedModel.id,
          date: new Date().toISOString(),
          messages: messages.map(m => ({ role: m.role, content: m.content })),
        }, ...prev];
      }
    });
  }, [messages]);

  const handleNewChat = useCallback(() => {
    setMessages([]);
    setActiveSessionId(null);
    setInput("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
  }, [setMessages, setInput]);

  const handleSelectSession = (session: ChatSession) => {
    setActiveSessionId(session.id);
    const model = AI_MODELS.find(m => m.id === session.model) ?? AI_MODELS[0];
    setSelectedModel(model);
    setMessages(session.messages.map((m, i) => ({ id: `msg-${i}`, role: m.role as "user" | "assistant", content: m.content })));
  };

  const handleDeleteSession = (id: string) => {
    setSessions(prev => prev.filter(s => s.id !== id));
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
      if (input.trim() && !isLoading) handleSubmit(e as unknown as React.FormEvent);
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
              {messages.map((msg) => (
                <ChatBubble
                  key={msg.id}
                  message={{
                    id: msg.id,
                    role: msg.role as "user" | "assistant",
                    content: msg.content,
                    timestamp: new Date(),
                  }}
                />
              ))}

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
            <form onSubmit={handleSubmit}>
              <div className="bg-white border-2 border-gray-200 rounded-2xl shadow-sm focus-within:border-[#1a3353] transition-colors overflow-hidden">
                {/* Textarea */}
                <div className="flex items-end gap-2 px-4 pt-3 pb-2">
                  <textarea
                    ref={textareaRef}
                    value={input}
                    onChange={handleChange}
                    onKeyDown={handleKeyDown}
                    rows={1}
                    placeholder={`Tanya ${selectedModel.name}...`}
                    disabled={isLoading}
                    className="flex-1 bg-transparent text-sm text-gray-800 placeholder-gray-400 resize-none outline-none leading-relaxed min-h-[22px]"
                    style={{ maxHeight: "160px" }}
                  />
                </div>

                {/* Bottom toolbar */}
                <div className="flex items-center justify-between px-3 pb-3">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      className="w-8 h-8 rounded-xl hover:bg-gray-100 flex items-center justify-center text-gray-400 hover:text-gray-600 transition-colors"
                      onClick={() => alert("Fitur lampiran segera hadir!")}
                      title="Lampirkan file"
                    >
                      <Paperclip size={15} />
                    </button>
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
                        disabled={!input.trim()}
                        className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all
                          ${input.trim()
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
              <kbd className="bg-gray-100 border border-gray-200 px-1 rounded">Shift+Enter</kbd> baris baru
            </p>
          </div>
        </div>

      </div>
    </div>
  );
}
