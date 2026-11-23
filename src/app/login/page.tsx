"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Box, BarChart3, Zap, Wifi, ChevronLeft } from "lucide-react";
import { useApp } from "@/contexts/AppContext";
import type { UserRole } from "@/types";

// ============================================================
// Login — Step 1: pilih divisi (klik kartu langsung lanjut)
//          Step 2: form username + password
// ============================================================

const ROLE_DATA = [
  {
    role: "finance" as UserRole,
    title: "Finance",
    division: "Finance & Billing",
    description: "Kelola tagihan, invoice klien, dan status prepayment",
    modules: ["Rekap Billing & Invoice", "Status Prepayment", "Invoice Jatuh Tempo", "AI Chat Assistant"],
    icon: <FileText size={20} />,
  },
  {
    role: "equipment" as UserRole,
    title: "Equipment",
    division: "Equipment & Depot",
    description: "Monitor stok kontainer, aktivitas gate, dan status segel",
    modules: ["Monitoring Stok Kontainer", "Log Gate-In / Gate-Out", "Status Segel & Kondisi", "AI Chat Assistant"],
    icon: <Box size={20} />,
  },
  {
    role: "repair" as UserRole,
    title: "Repair",
    division: "Repair Operation",
    description: "Perbaikan container dan peralatan terkait",
    modules: ["Executive Summary & KPI", "Overview Semua Divisi", "Performa Klien Principal", "AI Chat Assistant"],
    icon: <BarChart3 size={20} />,
  },
    {
    role: "hrmanagement" as UserRole,
    title: "HR Management",
    division: "Management",
    description: "Monitoring HR dan manajemen karyawan",
    modules: ["Executive Summary & KPI", "Overview Semua Divisi", "Performa Klien Principal", "AI Chat Assistant"],
    icon: <BarChart3 size={20} />,
  },
  {
    role: "it" as UserRole,
    title: "IT",
    division: "Information Technology",
    description: "Monitoring sistem IT dan manajemen infrastruktur",
    modules: ["Executive Summary & KPI", "Overview Semua Divisi", "Performa Klien Principal", "AI Chat Assistant"],
    icon: <BarChart3 size={20} />,
  },
    {
    role: "surveyor" as UserRole,
    title: "Surveyor",
    division: "Surveyor Division",
    description: "Monitoring aktivitas survey dan laporan terkait",
    modules: ["Executive Summary & KPI", "Overview Semua Divisi", "Performa Klien Principal", "AI Chat Assistant"],
    icon: <BarChart3 size={20} />,
  },
];

const MOCK_CREDS: Record<UserRole, { username: string; password: string }> = {
  finance:      { username: "finance",     password: "smrt123" },
  equipment:    { username: "equipment",   password: "smrt123" },
  operational:  { username: "operational", password: "smrt123" },
  repair:       { username: "repair",      password: "smrt123" },
  hrmanagement: { username: "hr",          password: "smrt123" },
  it:           { username: "it",          password: "smrt123" },
  surveyor:     { username: "surveyor",    password: "smrt123" },
};

// ── Left panel — shared between both steps ──────────────────
function LeftPanel({ showApiTag }: { showApiTag: boolean }) {
  return (
    <div className="hidden md:flex w-72 lg:w-80 flex-shrink-0 bg-[#1a3353] flex-col px-8 py-10 pt-70 min-h-screen">
      <div className="mb-auto login-enter-left">
        {/* Logo */}
        <div className="">
          <img src="./logo/LOGO.png" alt="SMRT AI Logo" className="w-80 h-20" />
        </div>
        <h1 className="text-[1.65rem] font-bold text-white leading-tight mb-2">
          SMRT Dashboard
        </h1>
        <p className="text-sm text-blue-200/75 leading-relaxed">
          Platform analitik dan operasional internal berbasis AI
        </p>
      </div>
      <p className="text-xs text-blue-200/40 leading-relaxed mt-10">
        Sistem ini hanya untuk penggunaan internal SMRT. Semua data bersifat simulasi.
      </p>
    </div>
  );
}

export default function LoginPage() {
  const { login } = useApp();
  const router = useRouter();

  const [step, setStep] = useState<"select" | "credentials">("select");
  const [selectedRole, setSelectedRole] = useState<UserRole | null>(null);
  const [hoveredRole, setHoveredRole] = useState<UserRole | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Clicking a card instantly goes to step 2
  const handleSelectRole = (role: UserRole) => {
    setSelectedRole(role);
    setStep("credentials");
    setError("");
    setUsername("");
    setPassword("");
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRole) return;
    setError("");
    const creds = MOCK_CREDS[selectedRole];
    if (username !== creds.username || password !== creds.password) {
      setError(`Username atau password salah. Gunakan: ${creds.username} / ${creds.password}`);
      return;
    }
    setLoading(true);
    login(selectedRole);
    await new Promise((r) => setTimeout(r, 400));
    router.push("/dashboard/chat");
  };

  const selectedData = ROLE_DATA.find((r) => r.role === selectedRole);

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Mobile top bar — branding visible on small screens */}
      <div className="md:hidden bg-[#1a3353] px-5 py-4">
        <div className="login-enter-left flex items-center gap-3">
          <div className="w-9 h-9 bg-white rounded-xl flex items-center justify-center flex-shrink-0">
            <Zap size={18} className="text-[#1a3353]" />
          </div>
          <span className="text-white font-bold text-base">SMRT AI Dashboard</span>
        </div>
      </div>

      <LeftPanel showApiTag={step === "select"} />

      {/* ── RIGHT PANEL ─────────────────────────────────────── */}
      <div
        className="flex-1 flex items-start md:items-center justify-center bg-white overflow-y-auto p-6 md:p-14"
        style={{
          backgroundImage: 'linear-gradient(rgba(255, 255, 255, 0.87), rgba(255, 255, 255, 0.87)), url("/logo/containerbg.png")',
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        <div className="login-enter-right w-full flex justify-center">

        {/* ── STEP 1: Pilih Divisi ── */}
        {step === "select" && (
          <div className="w-full max-w-5xl">
            <h2 className="text-lg font-semibold text-[#1a3353] mb-5">
              Pilih divisi Anda untuk melanjutkan
            </h2>

            {/* 1 col mobile → 2 col sm → 3 col from sm */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {ROLE_DATA.map((card) => {
                const isHovered  = hoveredRole === card.role;
                const isSelected = selectedRole === card.role;
                const navy = isHovered || isSelected;

                return (
                  <button
                    key={card.role}
                    onClick={() => handleSelectRole(card.role)}
                    onMouseEnter={() => setHoveredRole(card.role)}
                    onMouseLeave={() => setHoveredRole(null)}
                    className={`text-left rounded-2xl border-2 p-5 transition-all duration-150 cursor-pointer
                      ${navy
                        ? "bg-[#1a3353] border-[#1a3353] shadow-lg"
                        : "bg-white border-gray-200 hover:border-[#1a3353]/40"
                      }`}
                  >
                    {/* Icon + heading */}
                    <div className="flex items-center gap-3 mb-3">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors
                        ${navy ? "bg-white/15" : "bg-[#eef2f7]"}`}
                      >
                        <span className={navy ? "text-white" : "text-[#1a3353]"}>
                          {card.icon}
                        </span>
                      </div>
                      <div>
                        <p className={`font-bold text-sm ${navy ? "text-white" : "text-[#1a3353]"}`}>
                          {card.title}
                        </p>
                        <p className={`text-[11px] ${navy ? "text-blue-200/70" : "text-gray-400"}`}>
                          {card.division}
                        </p>
                      </div>
                    </div>

                    {/* Description */}
                    <p className={`text-sm font-medium mb-2.5 leading-snug
                      ${navy ? "text-white" : "text-[#1a3353]"}`}>
                      {card.description}
                    </p>

                    {/* Module list */}
                    <ul className="space-y-1">
                      {card.modules.map((m) => (
                        <li key={m} className={`flex items-center gap-1.5 text-xs
                          ${navy ? "text-blue-200/70" : "text-gray-400"}`}>
                          <span className={`w-1 h-1 rounded-full flex-shrink-0
                            ${navy ? "bg-blue-200/50" : "bg-gray-300"}`} />
                          {m}
                        </li>
                      ))}
                    </ul>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ── STEP 2: Form Credentials ── */}
        {step === "credentials" && (
          <div className="login-enter-right w-full max-w-sm bg-white p-6 rounded-xl shadow-md">
            {/* Badge divisi */}
            <div className="inline-flex items-center bg-gray-100 rounded-full px-3.5 py-1 mb-5">
              <span className="text-xs text-gray-600 font-medium">
                Divisi {selectedData?.title}
              </span>
            </div>

            <h2 className="text-2xl font-bold text-[#1a3353] mb-1">
              Masuk ke akun Anda
            </h2>
            <p className="text-sm text-gray-400 mb-7">
              Gunakan username dan password internal SMRT.
            </p>

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Username
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Masukkan username"
                  autoFocus
                  className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 focus:border-[#1a3353] focus:outline-none text-sm text-gray-800 placeholder-gray-400 transition-colors"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:border-[#1a3353] focus:outline-none text-sm text-gray-800 placeholder-gray-400 transition-colors"
                />
              </div>

              {error && (
                <p className="text-xs text-red-500 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading || !username || !password}
                className="w-full py-3 rounded-xl bg-[#1a3353] hover:bg-[#152a44] text-white font-semibold text-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-2 mt-1"
              >
                {loading
                  ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  : "Masuk"
                }
              </button>
            </form>

            <button
              onClick={() => { setStep("select"); setError(""); setSelectedRole(null); setHoveredRole(null); }}
              className="mt-5 flex items-center gap-1 text-sm text-[#1a3353] hover:underline"
            >
              <ChevronLeft size={14} />
              Ganti divisi
            </button>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
