"use client";

import React, { createContext, useContext, useState, useCallback } from "react";
import type { UserProfile, UserRole } from "@/types";

// ============================================================
// App Context — Role & Session Management
// ============================================================

interface AppContextValue {
  user: UserProfile | null;
  login: (role: UserRole) => void;
  logout: () => void;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  theme: "dark" | "light";
  toggleTheme: () => void;
}

const ROLE_PROFILES: Record<UserRole, Omit<UserProfile, "id">> = {
  finance: {
    name: "Dewi Rahmawati",
    role: "finance",
    division: "Finance & Billing",
    avatar: "DR",
  },
  equipment: {
    name: "Budi Santoso",
    role: "equipment",
    division: "Equipment & Depot",
    avatar: "BS",
  },
  operational: {
    name: "Ahmad Fauzi",
    role: "operational",
    division: "Operations & Management",
    avatar: "AF",
  },
  repair: {
    name: "Rudi Repair",
    role: "repair",
    division: "Repair Operation",
    avatar: "RR",
  },
  hrmanagement: {
    name: "Hana HR",
    role: "hrmanagement",
    division: "HR Management",
    avatar: "HH",
  },
  it: {
    name: "Ivan IT",
    role: "it",
    division: "Information Technology",
    avatar: "IT",
  },
  surveyor: {
    name: "Sari Surveyor",
    role: "surveyor",
    division: "Surveyor Division",
    avatar: "SS",
  },
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  const login = useCallback((role: UserRole) => {
    setUser({
      id: `user-${Date.now()}`,
      ...ROLE_PROFILES[role],
    });
  }, []);

  const logout = useCallback(() => {
    setUser(null);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === "dark" ? "light" : "dark"));
  }, []);

  return (
    <AppContext.Provider
      value={{ user, login, logout, sidebarOpen, setSidebarOpen, theme, toggleTheme }}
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
