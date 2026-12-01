"use client";

import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import type { UserProfile, UserRole } from "@/types";

// ============================================================
// App Context — sesi user berasal dari database (cookie httpOnly)
// ============================================================

interface AppContextValue {
  user: UserProfile | null;
  authLoading: boolean;
  login: (username: string, password: string, role?: UserRole) => Promise<{ ok: true } | { ok: false; error: string }>;
  logout: () => Promise<void>;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  theme: "dark" | "light";
  toggleTheme: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data) => { if (!cancelled) setUser(data.user ?? null); })
      .catch(() => { if (!cancelled) setUser(null); })
      .finally(() => { if (!cancelled) setAuthLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const login = useCallback<AppContextValue["login"]>(async (username, password, role) => {
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: username, password, role }),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error ?? "Login gagal" };
      setUser(data.user);
      return { ok: true };
    } catch {
      return { ok: false, error: "Tidak dapat terhubung ke server" };
    }
  }, []);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setUser(null);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === "dark" ? "light" : "dark"));
  }, []);

  return (
    <AppContext.Provider
      value={{ user, authLoading, login, logout, sidebarOpen, setSidebarOpen, theme, toggleTheme }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
