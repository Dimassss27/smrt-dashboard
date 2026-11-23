"use client";

import { useState } from "react";
import { Download, FileText, ChevronLeft, ChevronRight } from "lucide-react";
import type { TableData } from "@/types";

interface DataTableProps {
  data: TableData;
}

export default function DataTable({ data }: DataTableProps) {
  const [page, setPage] = useState(0);
  const pageSize = 6;
  const totalPages = Math.ceil(data.rows.length / pageSize);
  const paginatedRows = data.rows.slice(page * pageSize, (page + 1) * pageSize);

  const handleDownloadExcel = async () => {
    try {
      const XLSX = await import("xlsx");
      const ws = XLSX.utils.aoa_to_sheet([data.columns, ...data.rows]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Data");
      XLSX.writeFile(wb, `${data.title.replace(/\s+/g, "_")}.xlsx`);
    } catch {
      alert("Gagal mengunduh Excel.");
    }
  };

  const handleExportPDF = async () => {
    try {
      const { default: jsPDF } = await import("jspdf");
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      await import("jspdf-autotable");
      const doc = new jsPDF({ orientation: "landscape" });
      doc.setFontSize(13);
      doc.text(data.title, 14, 16);
      doc.setFontSize(9);
      doc.text(`${new Date().toLocaleString("id-ID")} | SMRT AI Dashboard`, 14, 23);
      // @ts-expect-error autoTable added by plugin
      doc.autoTable({
        head: [data.columns],
        body: data.rows,
        startY: 28,
        styles: { fontSize: 8 },
        headStyles: { fillColor: [26, 51, 83] },
        alternateRowStyles: { fillColor: [245, 247, 250] },
      });
      doc.save(`${data.title.replace(/\s+/g, "_")}.pdf`);
    } catch {
      alert("Gagal mengekspor PDF.");
    }
  };

  return (
    <div className="mt-3 rounded-xl border border-gray-200 bg-white overflow-hidden shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 bg-gray-50">
        <div className="min-w-0 mr-3">
          <p className="text-sm font-semibold text-[#1a3353] truncate">{data.title}</p>
          {data.summary && (
            <p className="text-xs text-gray-400 mt-0.5 truncate">{data.summary}</p>
          )}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={handleDownloadExcel}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-600 hover:bg-green-500 text-white text-xs font-medium transition-colors"
          >
            <Download size={12} />
            <span className="hidden sm:inline">Download Excel</span>
            <span className="sm:hidden">xlsx</span>
          </button>
          <button
            onClick={handleExportPDF}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1a3353] hover:bg-[#152a44] text-white text-xs font-medium transition-colors"
          >
            <FileText size={12} />
            <span className="hidden sm:inline">Export PDF</span>
            <span className="sm:hidden">pdf</span>
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-100">
              {data.columns.map((col) => (
                <th key={col} className="text-left px-4 py-2.5 text-gray-500 font-semibold whitespace-nowrap uppercase tracking-wide text-[10px]">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paginatedRows.map((row, i) => (
              <tr key={i} className="border-t border-gray-100 hover:bg-gray-50 transition-colors">
                {row.map((cell, j) => (
                  <td key={j} className="px-4 py-2.5 text-gray-700 whitespace-nowrap">
                    {String(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-2.5 border-t border-gray-100 bg-gray-50">
          <span className="text-xs text-gray-400">
            Hal. {page + 1} / {totalPages} ({data.rows.length} baris)
          </span>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              className="p-1.5 rounded-lg hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <ChevronLeft size={14} className="text-gray-500" />
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={page === totalPages - 1}
              className="p-1.5 rounded-lg hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <ChevronRight size={14} className="text-gray-500" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
