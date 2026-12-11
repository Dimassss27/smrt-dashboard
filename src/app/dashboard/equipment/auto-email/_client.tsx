"use client";

import { useEffect, useState } from "react";
import { Clock, Mail, Plus, Save, Trash2 } from "lucide-react";
import { parseEmailSchedule, type EmailSchedule } from "@/lib/email-schedule";

const dayLabels = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const inputClass = "w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-[#1a3353] focus:ring-2 focus:ring-blue-100 disabled:bg-gray-50";

export default function AutoEmailClient() {
  const [schedule, setSchedule] = useState<EmailSchedule | null>(null);
  const [timeZone, setTimeZone] = useState("Asia/Jakarta");
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/daily-movement/email-schedule", { signal: controller.signal, cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Gagal memuat pengaturan email.");
        const parsed = parseEmailSchedule(data.schedule);
        if (!parsed) throw new Error("Pengaturan email tidak valid.");
        setSchedule(parsed);
        setTimeZone(data.timeZone);
      } catch (loadError) {
        if (!controller.signal.aborted) setError(loadError instanceof Error ? loadError.message : "Gagal memuat pengaturan email.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  function update(next: EmailSchedule) {
    setSchedule(next);
    setMessage(null);
    setError(null);
  }

  function addRecipient() {
    if (!schedule) return;
    const candidate = address.trim();
    const parsed = parseEmailSchedule({ ...schedule, enabled: false, recipients: [...schedule.recipients, candidate] });
    if (!parsed) {
      setError("Alamat email tidak valid, sudah ada, atau jumlah penerima melebihi 100.");
      return;
    }
    update({ ...schedule, recipients: parsed.recipients });
    setAddress("");
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!schedule) return;
    const parsed = parseEmailSchedule(schedule);
    if (!parsed) {
      setError("Pilih minimal satu hari dan tambahkan penerima untuk mengaktifkan jadwal.");
      return;
    }
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch("/api/daily-movement/email-schedule", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Gagal menyimpan jadwal.");
      setSchedule(data.schedule);
      setMessage("Pengaturan email berhasil disimpan.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Gagal menyimpan jadwal.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-5 md:p-8">
      <header className="border-b border-gray-200 pb-5">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase text-teal-700"><Mail size={15} /> Daily Movement</div>
        <h1 className="mt-2 text-2xl font-semibold text-[#1a3353]">Auto Email</h1>
        <p className="mt-1 text-sm text-gray-600">Laporan movement untuk hari sebelumnya.</p>
      </header>

      {loading && <p className="text-sm text-gray-500">Memuat pengaturan...</p>}
      {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p>}

      {schedule && (
        <form onSubmit={save} className="space-y-7">
          <div className="flex items-center justify-between gap-4 border-b border-gray-200 pb-5">
            <div>
              <h2 className="text-sm font-semibold text-gray-900">Pengiriman otomatis</h2>
              <p className="mt-1 text-xs text-gray-500">{schedule.enabled ? "Aktif" : "Nonaktif"}</p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={schedule.enabled} onChange={event => update({ ...schedule, enabled: event.target.checked })} className="h-4 w-4 accent-[#1a3353]" /> Aktif
            </label>
          </div>

          <section className="space-y-4 border-b border-gray-200 pb-6">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900"><Clock size={16} className="text-teal-700" /> Jadwal</h2>
            <div className="grid gap-5 sm:grid-cols-[180px_1fr]">
              <label className="space-y-1.5 text-xs font-medium text-gray-700">Waktu ({timeZone})
                <input type="time" required value={schedule.time} onChange={event => update({ ...schedule, time: event.target.value })} className={inputClass} />
              </label>
              <fieldset>
                <legend className="mb-2 text-xs font-medium text-gray-700">Hari pengiriman</legend>
                <div className="flex flex-wrap gap-x-4 gap-y-3">
                  {dayLabels.map((label, day) => (
                    <label key={label} className="inline-flex items-center gap-1.5 text-sm text-gray-700">
                      <input type="checkbox" checked={schedule.days.includes(day)} onChange={event => update({
                        ...schedule,
                        days: event.target.checked ? [...schedule.days, day] : schedule.days.filter(item => item !== day),
                      })} className="h-4 w-4 accent-[#1a3353]" /> {label}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          </section>

          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900"><Mail size={16} className="text-teal-700" /> Penerima</h2>
              <span className="text-xs text-gray-500">{schedule.recipients.length} penerima</span>
            </div>
            <p className="text-xs text-gray-500">Penerima tambahan pada konfigurasi SMTP_CC tetap menerima salinan.</p>
            <div className="flex gap-2">
              <label className="min-w-0 flex-1"><span className="sr-only">Alamat email penerima</span>
                <input type="email" value={address} onChange={event => setAddress(event.target.value)} onKeyDown={event => {
                  if (event.key === "Enter") { event.preventDefault(); addRecipient(); }
                }} placeholder="nama@perusahaan.com" className={inputClass} />
              </label>
              <button type="button" onClick={addRecipient} disabled={!address.trim()} className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"><Plus size={16} /> Tambah</button>
            </div>
            <div className="overflow-hidden rounded-md border border-gray-200">
              {schedule.recipients.length === 0 ? (
                <p className="px-4 py-5 text-sm text-gray-500">Belum ada penerima.</p>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {schedule.recipients.map(recipient => (
                    <li key={recipient} className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <span className="min-w-0 break-all text-sm text-gray-800">{recipient}</span>
                      <button type="button" title={`Hapus ${recipient}`} aria-label={`Hapus ${recipient}`} onClick={() => update({
                        ...schedule, recipients: schedule.recipients.filter(item => item !== recipient),
                      })} className="rounded p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-700"><Trash2 size={16} /></button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <div className="flex justify-end border-t border-gray-200 pt-4">
            <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-md bg-[#1a3353] px-4 py-2 text-sm font-semibold text-white hover:bg-[#244768] disabled:opacity-50"><Save size={16} /> {saving ? "Menyimpan..." : "Simpan pengaturan"}</button>
          </div>
        </form>
      )}
    </div>
  );
}