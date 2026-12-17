"use client";

import { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import Sidebar from "@/components/layout/Sidebar";
import TopNavbar from "@/components/layout/TopNavbar";
import { useApp } from "@/contexts/AppContext";

const PAGE_META: Record<string, { title: string; subtitle: string }> = {
  "/dashboard/chat":                       { title: "AI Chat",             subtitle: "SMRT AI Assistant" },
  "/dashboard/users":                      { title: "Kelola Akun",         subtitle: "IT Â· Manajemen user & role" },
  "/dashboard/overview":                   { title: "Status Prepayment",   subtitle: "Finance · Finance & Billing" },
  "/dashboard/billing":                    { title: "Rekap Billing",       subtitle: "Finance · Finance & Billing" },
  "/dashboard/containers":                 { title: "Invoice Jatuh Tempo", subtitle: "Finance · Finance & Billing" },
  "/dashboard/equipment/daily-movement":   { title: "Daily Movement",      subtitle: "Equipment · Equipment & Depot" },
  "/dashboard/equipment/live-tracking":    { title: "Live Tracking",        subtitle: "Equipment · Equipment & Depot" },
};

const ROLE_PAGE_META: Record<string, Record<string, { title: string; subtitle: string }>> = {
  equipment: {
    "/dashboard/overview":                 { title: "Overview",         subtitle: "Equipment · Equipment & Depot" },
    "/dashboard/containers":               { title: "Stok Kontainer",   subtitle: "Equipment · Equipment & Depot" },
    "/dashboard/equipment/daily-movement": { title: "Daily Movement",   subtitle: "Equipment · Equipment & Depot" },
  },
  operational: {
    "/dashboard/overview": { title: "Executive Summary", subtitle: "Operational · Operations & Management" },
    "/dashboard/billing":  { title: "Klien Principal",   subtitle: "Operational · Operations & Management" },
  },
};

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, authLoading } = useApp();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) router.replace("/login");
  }, [user, authLoading, router]);

  if (!user) {
    return (
      <div className="min-h-screen bg-[#1a3353] flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-white/20 border-t-white rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-blue-200/60">Memeriksa sesi...</p>
        </div>
      </div>
    );
  }

  const roleMeta = ROLE_PAGE_META[user.role]?.[pathname];
  const meta = roleMeta ?? PAGE_META[pathname] ?? { title: "Dashboard", subtitle: "SMRT AI" };

  return (
    /*
      Root bg navy = sidebar color.
      Content area white dengan rounded-tl-2xl rounded-bl-2xl →
      sudut kiri atas & bawah konten terlihat melengkung keluar dari navy sidebar.
      overflow-visible di root agar toggle button (-right-3) tidak terpotong.
    */
    <div className="flex h-screen bg-[#1a3353] overflow-hidden">
      {/* Sidebar wrapper — overflow visible agar toggle button tidak terpotong */}
      <div className="relative flex-shrink-0 overflow-visible z-10">
        <Sidebar mobileOpen={mobileMenuOpen} onMobileClose={() => setMobileMenuOpen(false)} />
      </div>

      {/* Content shell: white card melekat ke sisi kanan sidebar */}
      <div className="
        flex flex-col flex-1 min-w-0 overflow-hidden
        bg-white rounded-tl-[20px] rounded-bl-[20px]
      ">
        {/* Topbar — putih, no border, menyatu dengan content */}
        <TopNavbar
          onMenuClick={() => setMobileMenuOpen(true)}
          title={meta.title}
          subtitle={meta.subtitle}
        />
        {/* Page content area */}
        <main className="flex-1 overflow-y-auto bg-white">
          {children}
        </main>
      </div>
    </div>
  );
}
