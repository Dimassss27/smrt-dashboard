"use client";

import { FileText, CreditCard, Package, BarChart3, Sparkles, TrendingUp, Search } from "lucide-react";
import { useApp } from "@/contexts/AppContext";
import type { UserRole } from "@/types";

interface Shortcut {
  label: string;
  prompt: string;
  icon: React.ReactNode;
  roles: UserRole[];
}

const SHORTCUTS: Shortcut[] = [
  { label: "Rekap Billing Minggu Ini",    prompt: "Tampilkan rekap billing dan invoice SITC serta semua klien minggu ini",         icon: <FileText size={13} />, roles: ["finance"] },
  { label: "Cek Prepayment Pending",      prompt: "Tampilkan semua prepayment yang masih pending dan belum diaplikasikan",          icon: <CreditCard size={13} />, roles: ["finance"] },
  { label: "Invoice Jatuh Tempo",         prompt: "Cek invoice yang sudah jatuh tempo dan belum dibayar",                          icon: <TrendingUp size={13} />, roles: ["finance"] },
  { label: "Stok Kontainer Tersedia",     prompt: "Tampilkan inventori dan stok kontainer yang tersedia saat ini",                  icon: <Package size={13} />, roles: ["equipment"] },
  { label: "Log Gate-In / Gate-Out",      prompt: "Tampilkan log aktivitas gate in dan gate out kontainer terbaru",                 icon: <Search size={13} />, roles: ["equipment"] },
  { label: "Kontainer Butuh Perhatian",   prompt: "Cek kontainer yang sedang maintenance atau rusak dan perlu tindakan",           icon: <BarChart3 size={13} />, roles: ["equipment"] },
  { label: "Executive Summary",           prompt: "Berikan executive summary operasional SMRT minggu ini",                         icon: <Sparkles size={13} />, roles: ["operational"] },
  { label: "Overview Semua KPI",          prompt: "Tampilkan overview semua KPI operasional, finance, dan equipment bulan ini",    icon: <BarChart3 size={13} />, roles: ["operational"] },
  { label: "Ringkasan Klien Aktif",       prompt: "Tampilkan ringkasan performa semua klien dan principal aktif",                  icon: <TrendingUp size={13} />, roles: ["operational"] },
];

export default function PromptShortcuts({ onSelect }: { onSelect: (p: string) => void }) {
  const { user } = useApp();
  if (!user) return null;
  const visible = SHORTCUTS.filter((s) => s.roles.includes(user.role));

  return (
    <div className="px-4 py-2.5 border-b border-gray-200 bg-gray-50">
      <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest mb-2">
        Quick Prompts
      </p>
      {/* Scroll horizontal di mobile, wrap di sm+ */}
      <div className="flex gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible
                      [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
        {visible.map((s) => (
          <button
            key={s.label}
            onClick={() => onSelect(s.prompt)}
            className="flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg border border-gray-200 bg-white hover:border-[#1a3353] hover:text-[#1a3353] text-xs font-medium text-gray-600 transition-all whitespace-nowrap flex-shrink-0"
          >
            {s.icon}
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}
