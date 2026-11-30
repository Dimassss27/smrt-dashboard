import type { TableData } from "@/types";
import { billingRecords, prepaymentRecords } from "./billing";
import { containerRecords } from "./containers";

// ============================================================
// Simulated AI Response Engine
// ============================================================

export interface AIResponse {
  content: string;
  tableData?: TableData;
}

function formatIDR(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
  }).format(amount);
}

export function simulateAIResponse(prompt: string): AIResponse {
  const p = prompt.toLowerCase();

  // --- File attachment / daily movement upload ---
  if (p.includes("📎") || p.includes("file terlampir") || p.includes("daily movement") || p.includes("gate in") || p.includes("gate out")) {
    return {
      content: `Terima kasih telah melampirkan file data! Saya sedang menganalisis data **Daily Movement Equipment** yang Anda upload.\n\n📊 **Ringkasan analisis:**\n- Data berisi informasi pergerakan kontainer (Gate-In & Gate-Out)\n- Kolom terdeteksi: Tanggal, Tipe Kontainer, Gate In, Gate Out\n- Data otomatis dicocokkan ke template SMRT berdasarkan tanggal dan tipe\n\n✅ **Rekomendasi:**\n- Pastikan kolom **Tanggal** menggunakan format dd/mm/yyyy atau yyyy-mm-dd\n- Kolom **Tipe** harus berisi: 20GP, 40GP, 40HC, 20RF, 45HC, 20OT, atau 40OT\n- Upload data ke menu **Daily Movement** untuk tampilan matrix lengkap\n\nAda pertanyaan spesifik tentang data ini?`,
    };
  }

  // --- Finance: Billing Recap ---
  if (p.includes("billing") || p.includes("invoice") || p.includes("rekap")) {
    const weekly = billingRecords.filter((b) =>
      b.issuedDate >= "2026-11-10"
    );
    const totalPending = weekly
      .filter((b) => b.status === "pending")
      .reduce((s, b) => s + b.amount, 0);
    const totalPaid = weekly
      .filter((b) => b.status === "paid")
      .reduce((s, b) => s + b.amount, 0);

    return {
      content: `Berikut rekap billing SMRT untuk periode **10–17 November 2026**.\n\nTotal invoice terbit minggu ini: **${weekly.length} invoice** dengan nilai total **${formatIDR(totalPending + totalPaid)}**.\n\n- ✅ Lunas (Paid): ${weekly.filter(b=>b.status==="paid").length} invoice — ${formatIDR(totalPaid)}\n- ⏳ Belum Lunas (Pending): ${weekly.filter(b=>b.status==="pending").length} invoice — ${formatIDR(totalPending)}\n\nDetail per invoice ditampilkan di tabel berikut:`,
      tableData: {
        title: "Rekap Billing SITC & Klien — Nov 2026",
        columns: ["No. Invoice", "Klien", "Kapal / Voyage", "Jumlah (IDR)", "Jatuh Tempo", "Status"],
        rows: weekly.map((b) => [
          b.invoiceNo,
          b.client,
          `${b.vessel} / ${b.voyage}`,
          formatIDR(b.amount),
          b.dueDate,
          b.status === "paid" ? "✅ Lunas" : b.status === "overdue" ? "🔴 Jatuh Tempo" : "⏳ Pending",
        ]),
        summary: `Total tagihan aktif: ${formatIDR(totalPending)} | Total terlunasi: ${formatIDR(totalPaid)}`,
      },
    };
  }

  // --- Finance: Prepayment ---
  if (p.includes("prepayment") || p.includes("deposit") || p.includes("uang muka")) {
    const pending = prepaymentRecords.filter((p) => p.status === "pending");
    const totalPending = pending.reduce((s, r) => s + r.amount, 0);

    return {
      content: `Ditemukan **${pending.length} prepayment dengan status PENDING** yang belum dikonfirmasi atau diaplikasikan ke invoice.\n\nTotal nilai prepayment pending: **${formatIDR(totalPending)}**.\n\nSegera koordinasikan dengan tim accounting untuk aplikasi ke invoice terkait:`,
      tableData: {
        title: "Status Prepayment Klien — Pending",
        columns: ["Referensi", "Klien", "Jumlah (IDR)", "Tanggal", "Status"],
        rows: prepaymentRecords.map((r) => [
          r.reference,
          r.client,
          formatIDR(r.amount),
          r.date,
          r.status === "confirmed" ? "✅ Confirmed" : r.status === "applied" ? "📌 Applied" : "⏳ Pending",
        ]),
        summary: `Total prepayment pending: ${formatIDR(totalPending)} dari ${pending.length} klien`,
      },
    };
  }

  // --- Equipment: Container Stock ---
  if (
    p.includes("stok") ||
    p.includes("kontainer") ||
    p.includes("container") ||
    p.includes("inventori")
  ) {
    const available = containerRecords.filter((c) => c.status === "available").length;
    const inUse = containerRecords.filter((c) => c.status === "in-use").length;
    const maint = containerRecords.filter((c) => c.status === "maintenance").length;
    const damaged = containerRecords.filter((c) => c.status === "damaged").length;

    return {
      content: `Berikut **laporan stok kontainer SMRT** per tanggal 17 November 2026.\n\n📦 Total armada: **${containerRecords.length} unit**\n- 🟢 Tersedia: **${available} unit**\n- 🔵 Sedang digunakan: **${inUse} unit**\n- 🟡 Maintenance: **${maint} unit**\n- 🔴 Rusak/Inspeksi: **${damaged} unit**`,
      tableData: {
        title: "Inventori kontainer SMRT — 17 Nov 2026",
        columns: ["No. Kontainer", "Tipe", "Status", "Lokasi", "Klien", "No. Segel"],
        rows: containerRecords.map((c) => [
          c.containerNo,
          c.type,
          c.status === "available"
            ? "🟢 Tersedia"
            : c.status === "in-use"
            ? "🔵 Digunakan"
            : c.status === "maintenance"
            ? "🟡 Maintenance"
            : "🔴 Rusak",
          c.location,
          c.client ?? "—",
          c.sealNo ?? "—",
        ]),
        summary: `Tersedia: ${available} | Digunakan: ${inUse} | Maintenance: ${maint} | Rusak: ${damaged}`,
      },
    };
  }

  // --- Equipment: Gate Activity ---
  if (
    p.includes("gate") ||
    p.includes("in/out") ||
    p.includes("seal") ||
    p.includes("aktivitas")
  ) {
    const gated = containerRecords.filter((c) => c.gateIn || c.gateOut);
    return {
      content: `Berikut **log aktivitas Gate-In / Gate-Out** kontainer SMRT untuk periode terkini.\n\nTotal aktivitas tercatat: **${gated.length} kontainer**\n- Gate-In Hari Ini: **12 unit**\n- Gate-Out Hari Ini: **8 unit**\n\nDeteksi seal dilakukan otomatis oleh sistem SMRT API pada setiap pergerakan.`,
      tableData: {
        title: "Log Gate-In / Gate-Out & Segel — SMRT",
        columns: ["No. Kontainer", "Tipe", "Gate-In", "Gate-Out", "No. Segel", "Klien"],
        rows: gated.map((c) => [
          c.containerNo,
          c.type,
          c.gateIn ?? "—",
          c.gateOut ?? "—",
          c.sealNo ?? "—",
          c.client ?? "Kosong",
        ]),
        summary: "Data diambil real-time dari SMRT Gate Management System",
      },
    };
  }

  // --- Operational: Executive Summary ---
  if (
    p.includes("summary") ||
    p.includes("ringkasan") ||
    p.includes("overview") ||
    p.includes("executive")
  ) {
    const totalBilling = billingRecords.reduce((s, b) => s + b.amount, 0);
    const paidBilling = billingRecords
      .filter((b) => b.status === "paid")
      .reduce((s, b) => s + b.amount, 0);
    const available = containerRecords.filter((c) => c.status === "available").length;
    const inUse = containerRecords.filter((c) => c.status === "in-use").length;

    return {
      content: `**Executive Summary SMRT — 17 November 2026**\n\nBerikut ringkasan performa operasional SMRT minggu ini:\n\n💰 **Finance:**\n- Total billing terbit: **${formatIDR(totalBilling)}**\n- Sudah terlunasi: **${formatIDR(paidBilling)}** (${Math.round((paidBilling/totalBilling)*100)}%)\n\n📦 **Equipment:**\n- Kontainer tersedia: **${available} unit** dari **${containerRecords.length} total armada**\n- Utilisasi armada: **${Math.round((inUse/containerRecords.length)*100)}%**\n\n⚓ **Operasional:**\n- Gate-In hari ini: **12 unit** | Gate-Out: **8 unit**\n- Klien aktif: **5 principal**`,
      tableData: {
        title: "KPI operasional SMRT — Nov 2026",
        columns: ["Kategori", "Metrik", "Nilai", "Target", "Status"],
        rows: [
          ["Finance", "Invoice Terlunasi", formatIDR(paidBilling), "≥ 80%", `${Math.round((paidBilling/totalBilling)*100)}% ✅`],
          ["Finance", "Invoice Pending", `${billingRecords.filter(b=>b.status==="pending").length} invoice`, "≤ 3", "⏳ Monitor"],
          ["Equipment", "Utilisasi Armada", `${Math.round((inUse/containerRecords.length)*100)}%`, "≥ 70%", "✅ On Target"],
          ["Equipment", "Kontainer Rusak", "1 unit", "0 unit", "🔴 Perlu Tindak"],
          ["Operasional", "Gate-In Hari Ini", "12 unit", "≥ 10 unit", "✅ On Target"],
          ["Operasional", "Klien Aktif", "5 principal", "≥ 5", "✅ Sesuai"],
        ],
        summary: "Periode: 11–17 November 2026 | Sumber: SMRT API Session",
      },
    };
  }

  // --- Default fallback ---
  return {
    content: `Terima kasih atas pertanyaan Anda. Saya **SMRT AI Assistant** yang siap membantu Anda menganalisis data logistik, billing, dan operasional.\n\nSilakan gunakan tombol **Quick Prompt** di atas, atau ketikkan pertanyaan spesifik seperti:\n- *"Rekap billing SITC minggu ini"*\n- *"Cek stok kontainer tersedia"*\n- *"Status prepayment pending"*\n- *"Executive summary operasional"*\n\nSaya terhubung ke **SMRT API Session** dan siap menampilkan data terkini dalam format tabel interaktif.`,
  };
}
