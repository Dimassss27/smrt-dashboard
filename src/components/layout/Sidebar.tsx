"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  MessageSquare, FileText, Box, LayoutDashboard,
  Users, Zap, X, ChevronLeft, ChevronRight,
  LogOut, User, Clock, AlertCircle, TrendingUp, Mail, MapPin,
} from "lucide-react";
import { useApp } from "@/contexts/AppContext";
import type { UserRole } from "@/types";

interface NavItem { label: string; href: string; icon: React.ReactNode; }

const ROLE_NAV: Record<UserRole, NavItem[]> = {
  finance: [
    { label: "Rekap Billing",       href: "/dashboard/billing",    icon: <FileText size={16} /> },
    { label: "Status Prepayment",   href: "/dashboard/overview",   icon: <Clock size={16} /> },
    { label: "Invoice Jatuh Tempo", href: "/dashboard/containers", icon: <AlertCircle size={16} /> },
    { label: "Live Tracking",   href: "/dashboard/equipment/live-tracking", icon: <MapPin size={16} /> },
    { label: "AI Chat",             href: "/dashboard/chat",       icon: <MessageSquare size={16} /> },
  ],
  equipment: [
    { label: "Daily Movement",  href: "/dashboard/equipment/daily-movement",    icon: <TrendingUp size={16} /> },
    { label: "Live Tracking",   href: "/dashboard/equipment/live-tracking",     icon: <MapPin size={16} /> },
    { label: "Auto Email",      href: "/dashboard/equipment/auto-email",        icon: <Mail size={16} /> },
    { label: "AI Chat",         href: "/dashboard/chat",                        icon: <MessageSquare size={16} /> },
  ],
  operational: [
    { label: "Executive Summary", href: "/dashboard/overview",  icon: <LayoutDashboard size={16} /> },
    { label: "Klien Principal",   href: "/dashboard/billing",   icon: <Users size={16} /> },
    { label: "AI Chat",           href: "/dashboard/chat",      icon: <MessageSquare size={16} /> },
  ],
  repair: [
    { label: "Overview",   href: "/dashboard/overview", icon: <LayoutDashboard size={16} /> },
    { label: "AI Chat",    href: "/dashboard/chat",     icon: <MessageSquare size={16} /> },
  ],
  hrmanagement: [
    { label: "Overview",   href: "/dashboard/overview", icon: <LayoutDashboard size={16} /> },
    { label: "AI Chat",    href: "/dashboard/chat",     icon: <MessageSquare size={16} /> },
  ],
  it: [
    { label: "Overview",        href: "/dashboard/overview", icon: <LayoutDashboard size={16} /> },
    { label: "Kelola Akun",     href: "/dashboard/users",    icon: <Users size={16} /> },
    { label: "Auto Email",      href: "/dashboard/equipment/auto-email",    icon: <Mail size={16} /> },
    { label: "Live Tracking",   href: "/dashboard/equipment/live-tracking", icon: <MapPin size={16} /> },
    { label: "AI Chat",         href: "/dashboard/chat",     icon: <MessageSquare size={16} /> },
  ],
  surveyor: [
    { label: "Overview",   href: "/dashboard/overview", icon: <LayoutDashboard size={16} /> },
    { label: "AI Chat",    href: "/dashboard/chat",     icon: <MessageSquare size={16} /> },
  ],
};

const DIVISION_LABEL: Record<UserRole, string> = {
  finance:      "Divisi Finance",
  equipment:    "Divisi Equipment",
  operational:  "Divisi Operational",
  repair:       "Divisi Repair",
  hrmanagement: "HR Management",
  it:           "Divisi IT",
  surveyor:     "Divisi Surveyor",
};

export default function Sidebar({
  mobileOpen, onMobileClose,
}: { mobileOpen?: boolean; onMobileClose?: () => void }) {
  const { user, sidebarOpen, setSidebarOpen } = useApp();
  const pathname = usePathname();
  const items = user ? ROLE_NAV[user.role] : [];

  return (
    <>
      {mobileOpen && (
        <div className="fixed inset-0 bg-black/40 z-30 md:hidden" onClick={onMobileClose} />
      )}

      <aside
        style={{ width: sidebarOpen ? 208 : 60, flexShrink: 0 }}
        className="hidden md:flex flex-col bg-[#1a3353] h-full relative transition-[width] duration-300 ease-in-out"
      >
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          aria-label={sidebarOpen ? "Ciutkan sidebar" : "Perluas sidebar"}
          aria-expanded={sidebarOpen}
          style={{ right: -11 }}
          className="absolute top-1/2 -translate-y-1/2 z-30 w-[22px] h-[22px] rounded-full bg-white border border-gray-200 shadow flex items-center justify-center text-[#1a3353] hover:bg-gray-50 transition-colors"
        >
          {sidebarOpen ? <ChevronLeft size={11} /> : <ChevronRight size={11} />}
        </button>
        <SidebarInner items={items} activeHref={pathname}
          user={user} collapsed={!sidebarOpen} />
      </aside>

      <aside className={`md:hidden fixed left-0 top-0 z-40 h-full w-60 bg-[#1a3353] flex flex-col transform transition-transform duration-300 ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex justify-end p-3">
          <button onClick={onMobileClose} className="w-8 h-8 rounded-lg flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10">
            <X size={16} />
          </button>
        </div>
        <SidebarInner items={items} activeHref={pathname}
          onNavigate={onMobileClose}
          user={user} collapsed={false} />
      </aside>
    </>
  );
}

function SidebarInner({
  items, activeHref, onNavigate, user, collapsed,
}: {
  items: NavItem[]; activeHref: string; onNavigate?: () => void;
  user: ReturnType<typeof useApp>["user"]; collapsed: boolean;
}) {
  const router = useRouter();
  const { logout } = useApp();
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node))
        setProfileOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  return (
    <div className="flex flex-col h-full">

      {/* Logo */}
      <div className={`flex items-center gap-2.5 h-14 px-4 flex-shrink-0 ${collapsed ? "justify-center" : ""}`}>
        {!collapsed && (
          <span className="text-white font-bold text-sm whitespace-nowrap">SMRT AI</span>
        )}
      </div>

      <nav className="flex-1 py-2 px-2 md:pr-0">
        <ul>
          {items.map((item) => {
            const active = activeHref === item.href;

            return (
              <li
                key={item.href + item.label}
                className={`relative mb-0.5 last:mb-0 ${active ? "z-10" : ""}`}
              >
                <Link
                  href={item.href}
                  onNavigate={onNavigate}
                  title={collapsed ? item.label : undefined}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center py-[10px] text-sm font-medium rounded-xl transition-[color] duration-100 ${
                    collapsed ? "justify-center mx-2 px-0" : "mx-2 px-3 md:px-2"
                  } ${
                    active
                      ? `nav-item-active bg-white text-[#1a3353] md:mr-0 ${collapsed ? "md:ml-0 md:pr-2" : ""}`
                      : "md:mr-5 text-blue-100/60 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <span className="flex-shrink-0">{item.icon}</span>
                  {!collapsed && <span className="ml-3 md:ml-2 truncate">{item.label}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Profile */}
      {user && (
        <div className="px-2 pb-3 mt-auto flex-shrink-0 relative" ref={profileRef}>
          <button
            onClick={() => setProfileOpen(o => !o)}
            className={`w-full flex items-center rounded-xl bg-white/10 hover:bg-white/15 transition-colors px-3 py-2.5 ${collapsed ? "justify-center" : "gap-3"}`}
          >
            <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
              {user.avatar.charAt(0)}
            </div>
            {!collapsed && (
              <div className="min-w-0 text-left">
                <p className="text-white text-xs font-semibold truncate leading-tight">
                  {user.name.split(" ")[0]}
                </p>
                <p className="text-blue-200/60 text-[10px] truncate">{DIVISION_LABEL[user.role]}</p>
              </div>
            )}
          </button>

          {profileOpen && (
            <div className={`absolute bottom-full mb-2 bg-white rounded-xl shadow-xl border border-gray-100 overflow-hidden z-50 ${collapsed ? "left-14 w-44" : "left-2 right-2"}`}>
              <div className="px-4 py-3 border-b border-gray-100">
                <p className="text-sm font-semibold text-[#1a3353]">{user.name}</p>
                <p className="text-xs text-gray-400 mt-0.5">{DIVISION_LABEL[user.role]}</p>
              </div>
              <button className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 transition-colors">
                <User size={14} className="text-gray-400" /> Profil Saya
              </button>
              <button
                onClick={async () => { setProfileOpen(false); await logout(); router.push("/login"); }}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-red-500 hover:bg-red-50 transition-colors border-t border-gray-100"
              >
                <LogOut size={14} /> Keluar
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
