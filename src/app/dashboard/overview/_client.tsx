"use client";

import { TrendingUp, TrendingDown } from "lucide-react";
import { billingRecords } from "@/lib/mock-data/billing";
import { containerRecords } from "@/lib/mock-data/containers";

function fmt(n: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency", currency: "IDR",
    notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: 2,
  }).format(n);
}

const totalAmt  = billingRecords.reduce((s, b) => s + b.amount, 0);
const paidAmt   = billingRecords.filter(b => b.status === "paid").reduce((s, b) => s + b.amount, 0);
const available = containerRecords.filter(c => c.status === "available").length;
const inUse     = containerRecords.filter(c => c.status === "in-use").length;

const KPI = [
  { label: "Pendapatan bulan ini", value: "Rp 4,82 M", sub: "6,4% dari bulan lalu",         up: true  },
  { label: "Throughput depot",     value: "5.940 TEU",  sub: "4,1% dari bulan lalu",         up: true  },
  { label: "Kepuasan klien",       value: "4,6 / 5",    sub: "0,1 dari bulan lalu",          up: true  },
  { label: "Insiden terbuka",      value: "7",           sub: "2 berkurang",                  up: false },
];

const MONTHLY = [
  { month: "Mei", val: 5.1 }, { month: "Jun", val: 5.3 },
  { month: "Jul", val: 5.5 }, { month: "Agu", val: 5.6 },
  { month: "Sep", val: 5.7 }, { month: "Okt", val: 5.9 },
];
const maxVal = Math.max(...MONTHLY.map(m => m.val));

const KPI_BARS = [
  { label: "Pendapatan",      pct: 100 },
  { label: "Turnaround gate", pct: 92  },
  { label: "Akurasi invoice", pct: 97  },
  { label: "Utilisasi yard",  pct: 76  },
];

const STATUS_BADGE: Record<string, string> = {
  paid:    "bg-green-50 text-green-700 border border-green-200",
  pending: "bg-amber-50 text-amber-700 border border-amber-200",
  overdue: "bg-red-50 text-red-700 border border-red-200",
};
const STATUS_LABEL: Record<string, string> = {
  paid: "Lunas", pending: "Menunggu", overdue: "Terlambat",
};

export default function OverviewClient() {
  return (
    <div className="h-full overflow-y-auto p-5 md:p-6 space-y-5">

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {KPI.map((c) => (
          <div key={c.label} className="bg-white rounded-xl border border-gray-200 shadow-sm px-5 py-4">
            <p className="text-xs text-gray-400 mb-2 leading-tight">{c.label}</p>
            <p className="text-2xl font-bold text-[#1a3353] leading-tight mb-1">{c.value}</p>
            <p className={`text-xs font-medium flex items-center gap-1 ${c.up ? "text-green-500" : "text-red-500"}`}>
              {c.up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
              {c.sub}
            </p>
          </div>
        ))}
      </div>

      {/* Chart + KPI bars */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Bar chart */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
          <p className="text-sm font-semibold text-[#1a3353] mb-4">Throughput (ribu TEU)</p>
          <div className="flex items-end gap-2 sm:gap-3 h-36 sm:h-44">
            {MONTHLY.map((m) => {
              const h = (m.val / maxVal) * 100;
              return (
                <div key={m.month} className="flex-1 flex flex-col items-center gap-1">
                  <span className="text-[10px] text-gray-400">{m.val}</span>
                  <div className="w-full rounded-t-sm"
                    style={{ height: `${h}%`, background: m.month === "Okt" ? "#1a3353" : "#2d5a8e" }} />
                  <span className="text-[10px] text-gray-400">{m.month}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* KPI progress bars */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
          <p className="text-sm font-semibold text-[#1a3353] mb-5">Pencapaian target KPI</p>
          <div className="space-y-5">
            {KPI_BARS.map((kpi) => (
              <div key={kpi.label}>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-sm text-gray-600">{kpi.label}</span>
                  <span className="text-sm font-bold text-[#1a3353]">{kpi.pct}%</span>
                </div>
                <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full rounded-full"
                    style={{ width: `${kpi.pct}%`, background: kpi.pct >= 95 ? "#1a3353" : kpi.pct >= 80 ? "#2d5a8e" : "#64748b" }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent billing table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100">
          <p className="text-sm font-semibold text-[#1a3353]">Invoice terbaru</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-100">
                {["No. Invoice", "Klien", "Jumlah", "Status"].map((h) => (
                  <th key={h} className="text-left px-5 py-3 text-xs text-gray-400 font-medium whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {billingRecords.slice(0, 4).map((b) => (
                <tr key={b.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-5 py-3 text-sm text-[#2d5a8e] font-medium whitespace-nowrap">
                    {b.invoiceNo.replace("SMRT/INV/2026/11/", "INV-2411-").replace("SMRT/INV/2026/10/", "INV-2410-")}
                  </td>
                  <td className="px-5 py-3 text-sm text-[#2d5a8e] whitespace-nowrap">{b.client}</td>
                  <td className="px-5 py-3 text-sm text-gray-700 whitespace-nowrap">{fmt(b.amount)}</td>
                  <td className="px-5 py-3 whitespace-nowrap">
                    <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${STATUS_BADGE[b.status] ?? STATUS_BADGE.pending}`}>
                      {STATUS_LABEL[b.status] ?? b.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}
