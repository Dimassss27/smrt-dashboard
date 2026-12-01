"use client";

import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/contexts/AppContext";
import { ROLES, ROLE_DIVISIONS } from "@/lib/roles";
import type { UserRole } from "@/types";

interface AccountRow {
  id: string;
  name: string;
  role: UserRole;
  division: string;
  active: boolean;
}

const emptyForm = { name: "", password: "", role: "finance" as UserRole };

async function api(url: string, init?: RequestInit) {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Permintaan gagal");
  return data;
}

export default function UsersClient() {
  const { user } = useApp();
  const [rows, setRows] = useState<AccountRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api("/api/users");
      setRows(data.users);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat user");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === "it") load();
  }, [user?.role, load]);

  if (user && user.role !== "it") {
    return <div className="p-8 text-sm text-gray-500">Halaman ini hanya untuk admin (divisi IT).</div>;
  }

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    }
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    await run(async () => {
      await api("/api/users", { method: "POST", body: JSON.stringify(form) });
      setForm(emptyForm);
    });
    setSaving(false);
  };

  const resetPassword = (u: AccountRow) => {
    const password = window.prompt(`Password baru untuk ${u.name} (minimal 8 karakter):`);
    if (password) run(() => api(`/api/users/${u.id}`, { method: "PATCH", body: JSON.stringify({ password }) }));
  };

  const remove = (u: AccountRow) => {
    if (window.confirm(`Hapus akun ${u.name}? Riwayat chat akun ini juga ikut terhapus.`)) {
      run(() => api(`/api/users/${u.id}`, { method: "DELETE" }));
    }
  };

  const input = "px-3 py-2 rounded-xl border border-gray-200 focus:border-[#1a3353] focus:outline-none text-sm";

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <form onSubmit={create} className="border border-gray-200 rounded-2xl p-4 grid gap-3 md:grid-cols-5 items-end">
        <label className="text-xs text-gray-500 flex flex-col gap-1">Nama (dipakai untuk login)
          <input className={input} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
        </label>
        <label className="text-xs text-gray-500 flex flex-col gap-1">Password (min. 8)
          <input type="password" className={input} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} autoComplete="new-password" />
        </label>
        <label className="text-xs text-gray-500 flex flex-col gap-1">Divisi / role
          <select className={input} value={form.role} onChange={e => setForm({ ...form, role: e.target.value as UserRole })}>
            {ROLES.map(r => <option key={r} value={r}>{ROLE_DIVISIONS[r]}</option>)}
          </select>
        </label>
        <button disabled={saving || !form.name || form.password.length < 8}
          className="px-4 py-2 rounded-xl bg-[#1a3353] text-white text-sm font-semibold disabled:opacity-50">
          {saving ? "Menyimpan..." : "Buat akun"}
        </button>
      </form>

      {error && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5">{error}</p>}

      <div className="border border-gray-200 rounded-2xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs text-gray-500">
            <tr>
              <th className="px-3 py-2">Nama</th>
              <th className="px-3 py-2">Divisi / role</th><th className="px-3 py-2">Status</th>
              <th className="px-3 py-2 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={5} className="px-3 py-6 text-center text-gray-400">Memuat...</td></tr>}
            {rows.map(u => (
              <tr key={u.id} className="border-t border-gray-100">
                <td className="px-3 py-2 font-medium">{u.name}</td>
                <td className="px-3 py-2">
                  <select className="px-2 py-1 rounded-lg border border-gray-200 text-xs" value={u.role}
                    onChange={e => run(() => api(`/api/users/${u.id}`, { method: "PATCH", body: JSON.stringify({ role: e.target.value }) }))}>
                    {ROLES.map(r => <option key={r} value={r}>{ROLE_DIVISIONS[r]}</option>)}
                  </select>
                </td>
                <td className="px-3 py-2">
                  <span className={u.active ? "text-green-600" : "text-gray-400"}>{u.active ? "Aktif" : "Nonaktif"}</span>
                </td>
                <td className="px-3 py-2 text-right space-x-3 whitespace-nowrap">
                  <button className="text-xs text-[#1a3353] hover:underline" onClick={() => resetPassword(u)}>Reset password</button>
                  <button className="text-xs text-[#1a3353] hover:underline"
                    onClick={() => run(() => api(`/api/users/${u.id}`, { method: "PATCH", body: JSON.stringify({ active: !u.active }) }))}>
                    {u.active ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                  <button className="text-xs text-red-600 hover:underline" onClick={() => remove(u)}>Hapus</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
