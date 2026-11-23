"use client";

import { billingRecords } from "@/lib/mock-data/billing";

// ── helpers ──────────────────────────────────────────────────
function fmt(n: number, compact = true) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency", currency: "IDR",
    notation: compact ? "compact" : "standard",
    minimumFractionDigits: 0, maximumFractionDigits: compact ? 2 : 0,
  }).format(n);
}

const totalAmt  = billingRecords.reduce((s, b) => s + b.amount, 0);
const paidAmt   = billingRecords.filter(b => b.status === "paid").reduce((s, b) => s + b.amount, 0);
const pendAmt   = billingRecords.filter(b => b.status === "pending").reduce((s, b) => s + b.amount, 0);
const overAmt   = billingRecords.filter(b => b.status === "overdue").reduce((s, b) => s + b.amount, 0);
const totalInv  = billingRecords.length;

const paidPct   = Math.round((paidAmt / totalAmt) * 100);
const pendPct   = Math.round((pendAmt / totalAmt) * 100);
const overPct   = Math.round((overAmt / totalAmt) * 100);

// Monthly billing mock data
const MONTHLY = [
  { month: "Mei", val: 3.9 },
  { month: "Jun", val: 4.2 },
  { month: "Jul", val: 4.4 },
  { month: "Agu", val: 4.5 },
  { month: "Sep", val: 4.5 },
  { month: "Okt", val: 4.8 },
];
const maxVal = Math.max(...MONTHLY.map(m => m.val));

const STATUS_BADGE: Record<string, string> = {
  paid:    "bg-green-50 text-green-700 border border-green-200",
  pending: "bg-amber-50 text-amber-700 border border-amber-200",
  overdue: "bg-red-50 text-red-700 border border-red-200",
};
const STATUS_LABEL: Record<string, string> = {
  paid: "Lunas", pending: "Menunggu", overdue: "Terlambat",
};

export default function BillingClient() {
  const recent = billingRecords.slice(0, 6);

  return (
    <div className="h-full overflow-y-auto p-5 md:p-6 space-y-5">

      {/* ── KPI Cards ── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Total tagihan bulan ini", value: fmt(totalAmt), sub: "6,4% dari bulan lalu",    up: true  },
          { label: "Invoice terbit",           value: String(totalInv), sub: "18 invoice",           up: true  },
          { label: "Terbayar",                 value: fmt(paidAmt),  sub: `${paidPct}% dari tagihan`, up: true  },
          { label: "Belum terbayar",           value: fmt(overAmt + pendAmt), sub: "2,1%",           up: false },
        ].map((c) => (
          <div key={c.label} className="bg-white rounded-xl border border-gray-200 shadow-sm px-5 py-4">
            <p className="text-xs text-gray-400 mb-2 leading-tight">{c.label}</p>
            <p className="text-2xl font-bold text-[#1a3353] leading-tight mb-1">{c.value}</p>
            <p className={`text-xs font-medium ${c.up ? "text-green-500" : "text-red-500"}`}>
              {c.up ? "▲" : "▼"} {c.sub}
            </p>
          </div>
        ))}
      </div>

      {/* ── Chart + Status row ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

        {/* Bar chart */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
          <p className="text-sm font-semibold text-[#1a3353] mb-4">Tagihan per bulan (Rp miliar)</p>
          <div className="flex items-end gap-2 sm:gap-3 h-36 sm:h-44">
            {MONTHLY.map((m) => {
              const h = (m.val / maxVal) * 100;
              const isLast = m.month === "Okt";
              return (
                <div key={m.month} className="flex-1 flex flex-col items-center gap-1">
                  <span className="text-[10px] text-gray-400">{m.val}</span>
                  <div
                    className="w-full rounded-t-sm"
                    style={{ height: `${h}%`, background: isLast ? "#1a3353" : "#2d5a8e" }}
                  />
                  <span className="text-[10px] text-gray-400">{m.month}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Status pembayaran */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
          <p className="text-sm font-semibold text-[#1a3353] mb-5">Status pembayaran</p>
          <div className="space-y-5">
            {[
              { label: "Lunas",     pct: paidPct, color: "#1a3353" },
              { label: "Menunggu",  pct: pendPct, color: "#2d5a8e" },
              { label: "Terlambat", pct: overPct, color: "#64748b" },
            ].map((row) => (
              <div key={row.label}>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-sm text-gray-600">{row.label}</span>
                  <span className="text-sm font-bold text-[#1a3353]">{row.pct}%</span>
                </div>
                <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${row.pct}%`, background: row.color }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Invoice terbaru ── */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100">
          <p className="text-sm font-semibold text-[#1a3353]">Invoice terbaru</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-100">
                {["No. Invoice", "Klien", "Jumlah", "Status"].map((h) => (
                  <th key={h} className="text-left px-5 py-3 text-xs text-gray-400 font-medium whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {recent.map((b) => (
                <tr key={b.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-5 py-3 text-sm text-[#2d5a8e] whitespace-nowrap font-medium">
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
