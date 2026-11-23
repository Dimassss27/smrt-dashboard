"use client";

import { useState } from "react";
import { Download, TrendingUp, TrendingDown, ArrowRight } from "lucide-react";

// ── Mock data ─────────────────────────────────────────────────
const TODAY = "17 November 2026";

const SUMMARY = [
  { label: "Total Gate-In",   value: 12, sub: "unit masuk hari ini",   up: true,  trend: "+3 vs kemarin" },
  { label: "Total Gate-Out",  value: 8,  sub: "unit keluar hari ini",  up: true,  trend: "+1 vs kemarin" },
  { label: "Net Movement",    value: +4, sub: "penambahan bersih",      up: true,  trend: "Stok naik" },
  { label: "Waiting Release", value: 2,  sub: "menunggu release",       up: false, trend: "Perlu tindak" },
];

const MONTHLY = [
  { month: "Mei", gateIn: 8,  gateOut: 7  },
  { month: "Jun", gateIn: 10, gateOut: 9  },
  { month: "Jul", gateIn: 11, gateOut: 10 },
  { month: "Agu", gateIn: 13, gateOut: 11 },
  { month: "Sep", gateIn: 12, gateOut: 10 },
  { month: "Okt", gateIn: 12, gateOut: 8  },
];
const maxBar = Math.max(...MONTHLY.map(m => m.gateIn));

const KPI_BARS = [
  { label: "Utilisasi armada",     pct: 70 },
  { label: "Ketepatan gate-out",   pct: 92 },
  { label: "Kontainer siap pakai", pct: 85 },
];

type MvtStatus = "gate-in" | "gate-out" | "waiting" | "release";

interface Movement {
  id: string;
  time: string;
  containerNo: string;
  type: string;
  status: MvtStatus;
  client: string;
  location: string;
  driver?: string;
  sealNo?: string;
}

const MOVEMENTS: Movement[] = [
  { id: "M001", time: "07:12", containerNo: "SITC1234567", type: "20GP", status: "gate-in",  client: "SITC Container Lines",   location: "CY Merak — Block A", driver: "Budi S.",  sealNo: "SMRT-S-220341" },
  { id: "M002", time: "07:45", containerNo: "WHLU8876543", type: "40HC", status: "gate-out", client: "Wan Hai Lines",           location: "CY Merak — Block B", driver: "Andi R." },
  { id: "M003", time: "08:00", containerNo: "PILN5543210", type: "40GP", status: "gate-in",  client: "PIL (Pacific Int'l Lines)",location: "CY Panjang — Block C", driver: "Hendra K.", sealNo: "SMRT-S-220355" },
  { id: "M004", time: "08:30", containerNo: "MRTU3312890", type: "20GP", status: "waiting",  client: "Meratus Line",           location: "Waiting Area",       driver: "Rudi M." },
  { id: "M005", time: "09:00", containerNo: "SITC9988001", type: "40HC", status: "gate-out", client: "SITC Container Lines",   location: "CY Merak — Block A", driver: "Doni P." },
  { id: "M006", time: "09:15", containerNo: "TNTL6677123", type: "20GP", status: "gate-in",  client: "Tanto Intim Line",       location: "CY Panjang — Block A", driver: "Fajar W.", sealNo: "SMRT-S-220360" },
  { id: "M007", time: "09:45", containerNo: "WHLU1123456", type: "20RF", status: "gate-in",  client: "Wan Hai Lines",          location: "Reefer Area — Merak", driver: "Irwan S.", sealNo: "SMRT-S-220344" },
  { id: "M008", time: "10:00", containerNo: "PILN7765432", type: "40GP", status: "release",  client: "PIL (Pacific Int'l Lines)",location: "Inspection Area",   driver: "Guntur A." },
  { id: "M009", time: "10:30", containerNo: "SITC4455667", type: "20GP", status: "gate-out", client: "SITC Container Lines",   location: "CY Merak — Block D", driver: "Yusuf H." },
  { id: "M010", time: "11:00", containerNo: "MRTU8899012", type: "40HC", status: "gate-in",  client: "Meratus Line",           location: "CY Panjang — Block B", driver: "Hasan R.", sealNo: "SMRT-S-220370" },
  { id: "M011", time: "11:30", containerNo: "SITC2211334", type: "20GP", status: "gate-in",  client: "SITC Container Lines",   location: "CY Merak — Block C", driver: "Rizal M.", sealNo: "SMRT-S-220375" },
  { id: "M012", time: "12:00", containerNo: "TNTL9900112", type: "40GP", status: "waiting",  client: "Tanto Intim Line",       location: "Waiting Area",       driver: "Surya D." },
];

const STATUS_STYLE: Record<MvtStatus, { badge: string; label: string; dot: string }> = {
  "gate-in":  { badge: "bg-green-50 text-green-700 border border-green-200",  label: "Gate-In",  dot: "bg-green-500" },
  "gate-out": { badge: "bg-blue-50 text-blue-700 border border-blue-200",     label: "Gate-Out", dot: "bg-blue-500" },
  "waiting":  { badge: "bg-amber-50 text-amber-700 border border-amber-200",  label: "Waiting",  dot: "bg-amber-500" },
  "release":  { badge: "bg-purple-50 text-purple-700 border border-purple-200",label: "Release", dot: "bg-purple-500" },
};

export default function DailyMovementClient() {
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [filterType, setFilterType] = useState<string>("all");

  const filtered = MOVEMENTS.filter(m => {
    return (filterStatus === "all" || m.status === filterStatus)
        && (filterType === "all" || m.type === filterType);
  });

  return (
    <div className="h-full overflow-y-auto p-5 md:p-6 space-y-5">

      {/* Date header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <p className="text-xs text-gray-400">Periode</p>
          <p className="text-sm font-semibold text-[#1a3353]">{TODAY}</p>
        </div>
        <button className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1a3353] hover:bg-[#152a44] text-white text-xs font-medium transition-colors">
          <Download size={13} /> Export Excel
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {SUMMARY.map((s) => (
          <div key={s.label} className="bg-white rounded-xl border border-gray-200 shadow-sm px-5 py-4">
            <p className="text-xs text-gray-400 mb-2 leading-tight">{s.label}</p>
            <p className="text-2xl font-bold text-[#1a3353] leading-tight mb-1">
              {s.value > 0 ? `+${s.value}` : s.value}
            </p>
            <p className={`text-xs font-medium flex items-center gap-1 ${s.up ? "text-green-500" : "text-red-500"}`}>
              {s.up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
              {s.trend}
            </p>
          </div>
        ))}
      </div>

      {/* Chart + KPI bars */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Bar chart */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
          <p className="text-sm font-semibold text-[#1a3353] mb-4">Aktivitas Gate per Bulan</p>
          <div className="flex items-end gap-2 h-36 sm:h-44">
            {MONTHLY.map((m) => (
              <div key={m.month} className="flex-1 flex flex-col items-center gap-1">
                <span className="text-[10px] text-gray-400">{m.gateIn}</span>
                <div className="w-full flex gap-0.5 items-end" style={{ height: "80%" }}>
                  <div className="flex-1 rounded-t-sm bg-[#1a3353]"
                    style={{ height: `${(m.gateIn / maxBar) * 100}%` }} />
                  <div className="flex-1 rounded-t-sm bg-[#4a7ab5]"
                    style={{ height: `${(m.gateOut / maxBar) * 100}%` }} />
                </div>
                <span className="text-[10px] text-gray-400">{m.month}</span>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-4 mt-3">
            <div className="flex items-center gap-1.5 text-xs text-gray-500">
              <span className="w-3 h-2 rounded-sm bg-[#1a3353] inline-block" /> Gate-In
            </div>
            <div className="flex items-center gap-1.5 text-xs text-gray-500">
              <span className="w-3 h-2 rounded-sm bg-[#4a7ab5] inline-block" /> Gate-Out
            </div>
          </div>
        </div>

        {/* KPI bars */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
          <p className="text-sm font-semibold text-[#1a3353] mb-5">Status Armada</p>
          <div className="space-y-5">
            {KPI_BARS.map((kpi) => (
              <div key={kpi.label}>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-sm text-gray-600">{kpi.label}</span>
                  <span className="text-sm font-bold text-[#1a3353]">{kpi.pct}%</span>
                </div>
                <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full rounded-full transition-all"
                    style={{ width: `${kpi.pct}%`, background: kpi.pct >= 85 ? "#1a3353" : kpi.pct >= 70 ? "#2d5a8e" : "#64748b" }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Movement table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between flex-wrap gap-3">
          <p className="text-sm font-semibold text-[#1a3353]">Log Pergerakan Hari Ini</p>
          <div className="flex items-center gap-2 flex-wrap">
            {/* Status filter */}
            <div className="flex gap-1">
              {["all", "gate-in", "gate-out", "waiting", "release"].map((s) => (
                <button key={s} onClick={() => setFilterStatus(s)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                    filterStatus === s ? "bg-[#1a3353] text-white" : "text-gray-500 hover:bg-gray-100"
                  }`}>
                  {s === "all" ? "Semua" : STATUS_STYLE[s as MvtStatus]?.label ?? s}
                </button>
              ))}
            </div>
            {/* Type filter */}
            <div className="flex gap-1">
              {["all", "20GP", "40GP", "40HC", "20RF"].map((t) => (
                <button key={t} onClick={() => setFilterType(t)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                    filterType === t ? "bg-[#1a3353] text-white" : "text-gray-500 hover:bg-gray-100"
                  }`}>
                  {t === "all" ? "Tipe" : t}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50">
                {["Waktu", "No. Kontainer", "Tipe", "Status", "Klien", "Lokasi", "Driver", "No. Segel"].map(h => (
                  <th key={h} className="text-left px-5 py-3 text-xs font-medium text-gray-400 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.map((m) => {
                const st = STATUS_STYLE[m.status];
                return (
                  <tr key={m.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-5 py-3 text-sm font-mono text-gray-500 whitespace-nowrap">{m.time}</td>
                    <td className="px-5 py-3 text-sm font-medium text-[#2d5a8e] whitespace-nowrap">{m.containerNo}</td>
                    <td className="px-5 py-3">
                      <span className="text-xs font-semibold bg-gray-100 text-gray-600 px-2 py-1 rounded">{m.type}</span>
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ${st.badge}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                        {st.label}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-sm text-gray-600 whitespace-nowrap">{m.client}</td>
                    <td className="px-5 py-3 text-xs text-gray-500 whitespace-nowrap">{m.location}</td>
                    <td className="px-5 py-3 text-xs text-gray-500 whitespace-nowrap">{m.driver ?? "—"}</td>
                    <td className="px-5 py-3 text-xs font-mono text-gray-400 whitespace-nowrap">{m.sealNo ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3 border-t border-gray-100 bg-gray-50">
          <p className="text-xs text-gray-400">{filtered.length} dari {MOVEMENTS.length} pergerakan</p>
        </div>
      </div>
    </div>
  );
}
