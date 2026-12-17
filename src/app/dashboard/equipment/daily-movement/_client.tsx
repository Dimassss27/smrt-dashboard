"use client";

import React, { useState, useRef, useCallback, useMemo, useEffect } from "react";
import {
  Download, Upload, X, FileSpreadsheet,
  TrendingUp, TrendingDown, AlertCircle, Package,
} from "lucide-react";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import {
  CONTAINER_TYPES, IN_MOVEMENTS, OUT_MOVEMENTS, CARRIERS,
  type ContainerCounts, type DailyMovementRecord,
} from "@/types";

// ══════════════════════════════════════════════════════════════
// CONSTANTS & TYPES
// ══════════════════════════════════════════════════════════════

const ZERO_COUNTS: ContainerCounts = { "20": 0, "40GP": 0, "40HC": 0, "40HR": 0, "45": 0 };

const CONTAINER_LABELS: Record<string, string> = {
  "20": "20'",
  "40GP": "40' GP",
  "40HC": "40' HC",
  "40HR": "40' HR/FR/OT",
  "45": "45'",
};

const IN_LABELS: Record<string, string> = {
  IMPORT: "IMPORT",
  OB: "OB",
  ONHIRE: "ON HIRE",
};

const OUT_LABELS: Record<string, string> = {
  EXPORT: "EXPORT",
  REPO: "REPO",
  FREEUSE: "FREEUSE",
  OFFHIRE: "OFF HIRE",
};

// Table row (summary or per-carrier)
interface TableRow {
  date: string;
  inImport: ContainerCounts;
  inOB: ContainerCounts;
  inOnHire: ContainerCounts;
  outExport: ContainerCounts;
  outRepo: ContainerCounts;
  outFreeUse: ContainerCounts;
  outOffHire: ContainerCounts;
  stock: ContainerCounts;
  totalBoxIn: number;
  teuIn: number;
  totalBoxOut: number;
  teuOut: number;
  totalInOut: number;
  teuStock: number;
  totalBoxStock: number;
}

// ══════════════════════════════════════════════════════════════
// HELPER FUNCTIONS
// ══════════════════════════════════════════════════════════════

function calcTotalBox(c: ContainerCounts): number {
  return c["20"] + c["40GP"] + c["40HC"] + c["40HR"] + c["45"];
}

function calcTEU(c: ContainerCounts): number {
  return c["20"] * 1 + (c["40GP"] + c["40HC"] + c["40HR"]) * 2 + c["45"] * 2;
}

function addCounts(a: ContainerCounts, b: ContainerCounts): ContainerCounts {
  return {
    "20": a["20"] + b["20"],
    "40GP": a["40GP"] + b["40GP"],
    "40HC": a["40HC"] + b["40HC"],
    "40HR": a["40HR"] + b["40HR"],
    "45": a["45"] + b["45"],
  };
}

function subCounts(a: ContainerCounts, b: ContainerCounts): ContainerCounts {
  return {
    "20": a["20"] - b["20"],
    "40GP": a["40GP"] - b["40GP"],
    "40HC": a["40HC"] - b["40HC"],
    "40HR": a["40HR"] - b["40HR"],
    "45": a["45"] - b["45"],
  };
}

function formatDate(d: string): string {
  const dt = new Date(d + "T00:00:00");
  return dt.toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

function formatDateShort(d: string): string {
  const dt = new Date(d + "T00:00:00");
  return dt.toLocaleDateString("id-ID", { day: "2-digit", month: "short" });
}

/** Convert raw per-carrier records into table rows for a given carrier (or all) */
function buildTableRows(
  records: DailyMovementRecord[],
  carrierFilter?: string,
): TableRow[] {
  const filtered = carrierFilter ? records.filter(r => r.carrier === carrierFilter) : records;

  // Group by date
  const byDate = new Map<string, DailyMovementRecord[]>();
  for (const r of filtered) {
    if (!byDate.has(r.date)) byDate.set(r.date, []);
    byDate.get(r.date)!.push(r);
  }

  const dates = [...byDate.keys()].sort((a, b) => a.localeCompare(b));

  // Determine opening stock (from the first record of each carrier)
  const openingStockMap = new Map<string, ContainerCounts>();
  for (const r of filtered) {
    const opening = openingStockMap.get(r.carrier);
    if (!opening || (!hasContainerCounts(opening) && hasContainerCounts(r.openingStock))) {
      openingStockMap.set(r.carrier, { ...r.openingStock });
    }
  }

  // Running stock per carrier
  const runningStock = new Map<string, ContainerCounts>();
  for (const [carrier, os] of openingStockMap) {
    runningStock.set(carrier, { ...os });
  }

  const rows: TableRow[] = [];

  for (const date of dates) {
    const dayRecords = byDate.get(date)!;

    // Aggregate counts for the day
    let aggInImport = { ...ZERO_COUNTS };
    let aggInOB = { ...ZERO_COUNTS };
    let aggInOnHire = { ...ZERO_COUNTS };
    let aggOutExport = { ...ZERO_COUNTS };
    let aggOutRepo = { ...ZERO_COUNTS };
    let aggOutFreeUse = { ...ZERO_COUNTS };
    let aggOutOffHire = { ...ZERO_COUNTS };

    for (const r of dayRecords) {
      aggInImport = addCounts(aggInImport, r.inImport);
      aggInOB = addCounts(aggInOB, r.inOB);
      aggInOnHire = addCounts(aggInOnHire, r.inOnHire);
      aggOutExport = addCounts(aggOutExport, r.outExport);
      aggOutRepo = addCounts(aggOutRepo, r.outRepo);
      aggOutFreeUse = addCounts(aggOutFreeUse, r.outFreeUse);
      aggOutOffHire = addCounts(aggOutOffHire, r.outOffHire);

      // Update running stock
      const cur = runningStock.get(r.carrier) ?? { ...ZERO_COUNTS };
      const totalIn = addCounts(addCounts(r.inImport, r.inOB), r.inOnHire);
      const totalOut = addCounts(addCounts(addCounts(r.outExport, r.outRepo), r.outFreeUse), r.outOffHire);
      runningStock.set(r.carrier, subCounts(addCounts(cur, totalIn), totalOut));
    }

    // Calculate stock (sum of all running stocks)
    let stock = { ...ZERO_COUNTS };
    for (const s of runningStock.values()) {
      stock = addCounts(stock, s);
    }

    const totalInCounts = addCounts(addCounts(aggInImport, aggInOB), aggInOnHire);
    const totalOutCounts = addCounts(addCounts(addCounts(aggOutExport, aggOutRepo), aggOutFreeUse), aggOutOffHire);
    const totalBoxIn = calcTotalBox(totalInCounts);
    const totalBoxOut = calcTotalBox(totalOutCounts);
    const teuIn = calcTEU(totalInCounts);
    const teuOut = calcTEU(totalOutCounts);
    const teuStock = calcTEU(stock);
    const totalBoxStock = calcTotalBox(stock);

    rows.push({
      date,
      inImport: aggInImport,
      inOB: aggInOB,
      inOnHire: aggInOnHire,
      outExport: aggOutExport,
      outRepo: aggOutRepo,
      outFreeUse: aggOutFreeUse,
      outOffHire: aggOutOffHire,
      stock,
      totalBoxIn,
      teuIn,
      totalBoxOut,
      teuOut,
      totalInOut: totalBoxIn + totalBoxOut,
      teuStock,
      totalBoxStock,
    });
  }

  return rows;
}

function hasContainerCounts(counts: ContainerCounts): boolean {
  return CONTAINER_TYPES.some(type => counts[type] !== 0);
}

function calculateStockRecords(records: DailyMovementRecord[]): DailyMovementRecord[] {
  const calculated = records.map(record => ({ ...record, stock: { ...ZERO_COUNTS } }));
  const byCarrier = new Map<string, DailyMovementRecord[]>();

  for (const record of calculated) {
    const carrierRecords = byCarrier.get(record.carrier) ?? [];
    carrierRecords.push(record);
    byCarrier.set(record.carrier, carrierRecords);
  }

  for (const carrierRecords of byCarrier.values()) {
    carrierRecords.sort((a, b) => a.date.localeCompare(b.date));
    const openingStock = carrierRecords.find(record => hasContainerCounts(record.openingStock))?.openingStock
      ?? carrierRecords[0]?.openingStock
      ?? ZERO_COUNTS;
    let runningStock = { ...openingStock };

    for (const record of carrierRecords) {
      const totalIn = addCounts(addCounts(record.inImport, record.inOB), record.inOnHire);
      const totalOut = addCounts(
        addCounts(addCounts(record.outExport, record.outRepo), record.outFreeUse),
        record.outOffHire,
      );
      runningStock = subCounts(addCounts(runningStock, totalIn), totalOut);
      record.stock = { ...runningStock };
    }
  }

  return calculated;
}

// ══════════════════════════════════════════════════════════════
// SEED DATA  — semua carrier dari template Excel
// ══════════════════════════════════════════════════════════════

/** Opening stock (stock awal Oktober 2026) sesuai data template */
const OPENING_STOCK: Record<string, ContainerCounts> = {
  SITC:       { "20": 925,  "40GP": 18, "40HC": 1045, "40HR": 91,  "45": 39 },
  CMA:        { "20": 450,  "40GP": 12, "40HC": 520,  "40HR": 45,  "45": 15 },
  HGL:        { "20": 310,  "40GP": 8,  "40HC": 380,  "40HR": 30,  "45": 10 },
  INF:        { "20": 85,   "40GP": 2,  "40HC": 95,   "40HR": 8,   "45": 3  },
  YASUDA:     { "20": 120,  "40GP": 3,  "40HC": 140,  "40HR": 12,  "45": 4  },
  ASL:        { "20": 280,  "40GP": 6,  "40HC": 340,  "40HR": 25,  "45": 8  },
  SLA:        { "20": 180,  "40GP": 4,  "40HC": 210,  "40HR": 18,  "45": 5  },
  "SITC COWIN":{ "20": 95,  "40GP": 2,  "40HC": 110,  "40HR": 10,  "45": 3  },
  WINFAST:    { "20": 70,   "40GP": 1,  "40HC": 80,   "40HR": 7,   "45": 2  },
  UFC:        { "20": 55,   "40GP": 1,  "40HC": 65,   "40HR": 5,   "45": 2  },
  "QINGDAO HLT":{ "20": 40, "40GP": 1,  "40HC": 48,   "40HR": 4,   "45": 1  },
  BSL:        { "20": 35,   "40GP": 1,  "40HC": 42,   "40HR": 3,   "45": 1  },
  MAP:        { "20": 30,   "40GP": 0,  "40HC": 36,   "40HR": 3,   "45": 1  },
  SQIL:       { "20": 25,   "40GP": 0,  "40HC": 30,   "40HR": 2,   "45": 1  },
  JCCL:       { "20": 20,   "40GP": 0,  "40HC": 24,   "40HR": 2,   "45": 0  },
  MTSN:       { "20": 18,   "40GP": 0,  "40HC": 22,   "40HR": 2,   "45": 0  },
  VSB:        { "20": 15,   "40GP": 0,  "40HC": 18,   "40HR": 1,   "45": 0  },
  HGCL:       { "20": 12,   "40GP": 0,  "40HC": 15,   "40HR": 1,   "45": 0  },
  WHL:        { "20": 220,  "40GP": 5,  "40HC": 290,  "40HR": 20,  "45": 6  },
  FCL:        { "20": 65,   "40GP": 1,  "40HC": 78,   "40HR": 6,   "45": 2  },
  SNG:        { "20": 50,   "40GP": 1,  "40HC": 60,   "40HR": 5,   "45": 1  },
  ICON:       { "20": 45,   "40GP": 1,  "40HC": 54,   "40HR": 4,   "45": 1  },
  VAST:       { "20": 38,   "40GP": 1,  "40HC": 46,   "40HR": 4,   "45": 1  },
  LX:         { "20": 32,   "40GP": 0,  "40HC": 38,   "40HR": 3,   "45": 1  },
  MUSKAN:     { "20": 28,   "40GP": 0,  "40HC": 34,   "40HR": 3,   "45": 1  },
  SAFETRANS:  { "20": 24,   "40GP": 0,  "40HC": 29,   "40HR": 2,   "45": 0  },
  MAXON:      { "20": 20,   "40GP": 0,  "40HC": 24,   "40HR": 2,   "45": 0  },
  MWN:        { "20": 16,   "40GP": 0,  "40HC": 20,   "40HR": 1,   "45": 0  },
  CARU:       { "20": 14,   "40GP": 0,  "40HC": 17,   "40HR": 1,   "45": 0  },
  FDL:        { "20": 12,   "40GP": 0,  "40HC": 14,   "40HR": 1,   "45": 0  },
  OZTL:       { "20": 10,   "40GP": 0,  "40HC": 12,   "40HR": 1,   "45": 0  },
  TSLINE:     { "20": 8,    "40GP": 0,  "40HC": 10,   "40HR": 1,   "45": 0  },
  HKML:       { "20": 7,    "40GP": 0,  "40HC": 8,    "40HR": 1,   "45": 0  },
  LKA:        { "20": 6,    "40GP": 0,  "40HC": 7,    "40HR": 0,   "45": 0  },
  SEALEAD:    { "20": 5,    "40GP": 0,  "40HC": 6,    "40HR": 0,   "45": 0  },
  TCLC:       { "20": 5,    "40GP": 0,  "40HC": 6,    "40HR": 0,   "45": 0  },
  MHL:        { "20": 4,    "40GP": 0,  "40HC": 5,    "40HR": 0,   "45": 0  },
  TIL:        { "20": 4,    "40GP": 0,  "40HC": 5,    "40HR": 0,   "45": 0  },
  CAI:        { "20": 3,    "40GP": 0,  "40HC": 4,    "40HR": 0,   "45": 0  },
  TGL:        { "20": 3,    "40GP": 0,  "40HC": 4,    "40HR": 0,   "45": 0  },
  APL:        { "20": 3,    "40GP": 0,  "40HC": 3,    "40HR": 0,   "45": 0  },
  "KCA-OVP":  { "20": 2,    "40GP": 0,  "40HC": 3,    "40HR": 0,   "45": 0  },
  KCA:        { "20": 2,    "40GP": 0,  "40HC": 3,    "40HR": 0,   "45": 0  },
  CULINES:    { "20": 2,    "40GP": 0,  "40HC": 2,    "40HR": 0,   "45": 0  },
  NOBEL:      { "20": 2,    "40GP": 0,  "40HC": 2,    "40HR": 0,   "45": 0  },
  SGMW:       { "20": 1,    "40GP": 0,  "40HC": 2,    "40HR": 0,   "45": 0  },
  EW:         { "20": 1,    "40GP": 0,  "40HC": 1,    "40HR": 0,   "45": 0  },
};

function makeCounts(c20: number, c40GP: number, c40HC: number, c40HR: number, c45: number): ContainerCounts {
  return { "20": c20, "40GP": c40GP, "40HC": c40HC, "40HR": c40HR, "45": c45 };
}

/**
 * Seed data — semua carrier dari template, 10 hari November 2026.
 * Data ini muncul langsung saat halaman dibuka (sebelum user upload).
 * Format: [imp20, imp40, imp45, out20, out40, out45] per hari
 */
function generateSeedRecords(): DailyMovementRecord[] {
  // [imp20, imp40(GP+HC+HR), imp45, out20, out40, out45]
  const dailyProfile: Record<string, [number, number, number, number, number, number]> = {
    SITC:         [7, 11, 4,   19,  9, 0],
    CMA:          [5,  8, 2,   12,  6, 0],
    HGL:          [3,  5, 1,    8,  4, 0],
    INF:          [1,  2, 0,    2,  1, 0],
    YASUDA:       [2,  3, 0,    4,  2, 0],
    ASL:          [2,  4, 1,    6,  3, 0],
    SLA:          [1,  2, 0,    3,  1, 0],
    "SITC COWIN": [1,  2, 0,    2,  1, 0],
    WINFAST:      [1,  1, 0,    2,  1, 0],
    UFC:          [1,  1, 0,    1,  1, 0],
    "QINGDAO HLT":[0,  1, 0,    1,  0, 0],
    BSL:          [0,  1, 0,    1,  0, 0],
    MAP:          [0,  1, 0,    1,  0, 0],
    SQIL:         [0,  1, 0,    0,  1, 0],
    JCCL:         [0,  1, 0,    0,  1, 0],
    MTSN:         [0,  0, 0,    0,  0, 0],
    VSB:          [0,  0, 0,    0,  0, 0],
    HGCL:         [0,  0, 0,    0,  0, 0],
    WHL:          [1,  3, 0,    4,  2, 0],
    FCL:          [0,  1, 0,    1,  0, 0],
    SNG:          [0,  1, 0,    1,  0, 0],
    ICON:         [0,  1, 0,    0,  1, 0],
    VAST:         [0,  1, 0,    0,  1, 0],
    LX:           [0,  0, 0,    0,  0, 0],
    MUSKAN:       [0,  0, 0,    0,  0, 0],
    SAFETRANS:    [0,  0, 0,    0,  0, 0],
    MAXON:        [0,  0, 0,    0,  0, 0],
    MWN:          [0,  0, 0,    0,  0, 0],
    CARU:         [0,  0, 0,    0,  0, 0],
    FDL:          [0,  0, 0,    0,  0, 0],
    OZTL:         [0,  0, 0,    0,  0, 0],
    TSLINE:       [0,  0, 0,    0,  0, 0],
    HKML:         [0,  0, 0,    0,  0, 0],
    LKA:          [0,  0, 0,    0,  0, 0],
    SEALEAD:      [0,  0, 0,    0,  0, 0],
    TCLC:         [0,  0, 0,    0,  0, 0],
    MHL:          [0,  0, 0,    0,  0, 0],
    TIL:          [0,  0, 0,    0,  0, 0],
    CAI:          [0,  0, 0,    0,  0, 0],
    TGL:          [0,  0, 0,    0,  0, 0],
    APL:          [0,  0, 0,    0,  0, 0],
    "KCA-OVP":    [0,  0, 0,    0,  0, 0],
    KCA:          [0,  0, 0,    0,  0, 0],
    CULINES:      [0,  0, 0,    0,  0, 0],
    NOBEL:        [0,  0, 0,    0,  0, 0],
    SGMW:         [0,  0, 0,    0,  0, 0],
    EW:           [0,  0, 0,    0,  0, 0],
  };

  const records: DailyMovementRecord[] = [];

  for (const [carrier, profile] of Object.entries(dailyProfile)) {
    const os = OPENING_STOCK[carrier] ?? { ...ZERO_COUNTS };
    let runningStock = { ...os };

    for (let day = 1; day <= 10; day++) {
      const date = `2026-11-${String(day).padStart(2, "0")}`;
      const v = day % 3 === 0 ? 0.5 : 1; // Setiap 3 hari, volume setengah

      const imp20  = Math.round(profile[0] * v);
      const imp40  = Math.round(profile[1] * v);  // akan dibagi ke 40HC mayoritas
      const imp45  = Math.round(profile[2] * v);
      const out20  = Math.round(profile[3] * v);
      const out40  = Math.round(profile[4] * v);
      const out45  = Math.round(profile[5] * v);

      const inImport  = makeCounts(imp20, 0, imp40, 0, imp45);
      const outExport = makeCounts(out20, 0, out40, 0, out45);
      const outRepo   = makeCounts(Math.round(out20 * 0.3), 0, 0, 0, 0);

      // Update running stock
      const totalIn20  = imp20;
      const totalIn40  = imp40;
      const totalIn45  = imp45;
      const totalOut20 = out20 + Math.round(out20 * 0.3);
      const totalOut40 = out40;
      const totalOut45 = out45;

      runningStock = {
        "20":   Math.max(0, runningStock["20"]   + totalIn20  - totalOut20),
        "40GP": Math.max(0, runningStock["40GP"] + 0          - 0),
        "40HC": Math.max(0, runningStock["40HC"] + totalIn40  - totalOut40),
        "40HR": Math.max(0, runningStock["40HR"] + 0          - 0),
        "45":   Math.max(0, runningStock["45"]   + totalIn45  - totalOut45),
      };

      records.push({
        id: `${carrier}-${date}`,
        date,
        carrier,
        inImport,
        inOB:       { ...ZERO_COUNTS },
        inOnHire:   { ...ZERO_COUNTS },
        outExport,
        outRepo,
        outFreeUse: { ...ZERO_COUNTS },
        outOffHire: { ...ZERO_COUNTS },
        stock:      { ...runningStock },
        openingStock: { ...os },
      });
    }
  }

  return records;
}

// ══════════════════════════════════════════════════════════════
// Legacy ExcelJS layout builders; exports use the original OOXML template below.
// ══════════════════════════════════════════════════════════════

/** Warna header sesuai template Excel asli */
const COLORS = {
  headerDarkBlue:  "FF1A3353",
  inGreen:         "FF92D050",
  outBlue:         "FF00B0F0",
  stockGray:       "FFD9D9D9",
  teuYellow:       "FFFFFF00",
  totalOrange:     "FFFFC000",
  dateCol:         "FFBDD7EE",
  dataEven:        "FFFFFFFF",
  dataOdd:         "FFEBF3FD",
};

// ── ExcelJS style helpers ──────────────────────────────────────

type EJFill = ExcelJS.Fill;
type EJBorder = Partial<ExcelJS.Borders>;
type EJAlignment = Partial<ExcelJS.Alignment>;

function argbFill(argb: string): EJFill {
  return { type: "pattern", pattern: "solid", fgColor: { argb } };
}

const THIN_BORDER: EJBorder = {
  top:    { style: "thin", color: { argb: "FFBFBFBF" } },
  bottom: { style: "thin", color: { argb: "FFBFBFBF" } },
  left:   { style: "thin", color: { argb: "FFBFBFBF" } },
  right:  { style: "thin", color: { argb: "FFBFBFBF" } },
};

/** Apply header-style to a cell */
function styleHeader(
  cell: ExcelJS.Cell,
  value: string | number,
  fillArgb: string,
  bold = false,
  hAlign: ExcelJS.Alignment["horizontal"] = "center",
) {
  cell.value = value;
  cell.fill = argbFill(fillArgb);
  cell.font = { bold, color: { argb: "FF000000" }, size: 10 };
  cell.alignment = { horizontal: hAlign, vertical: "middle", wrapText: true };
  cell.border = THIN_BORDER;
}

/** Apply data-cell style to a cell */
function styleData(
  cell: ExcelJS.Cell,
  value: string | number | Date,
  fillArgb: string,
  numFmt?: string,
) {
  cell.value = value;
  cell.fill = argbFill(fillArgb);
  cell.font = { size: 10 };
  cell.alignment = { horizontal: "center", vertical: "middle" };
  cell.border = THIN_BORDER;
  if (numFmt) cell.numFmt = numFmt;
}

/**
 * Bangun worksheet per carrier — identik dengan sheet SITC/CMA/dll di template.
 * Layout (kolom A..BA):
 *   A       = DATED
 *   B-F     = IMP   20'/40'GP/40'HC/40'HR/45'
 *   G-K     = OB    20'/40'GP/40'HC/40'HR/45'
 *   L-P     = ON HIRE 20'/40'GP/40'HC/40'HR/45'
 *   Q       = T.TEUS (IN)
 *   R       = TOTAL BOX (IN)
 *   S-W     = EXPORT 20'/40'GP/40'HC/40'HR/45'
 *   X-AB    = REPO   20'/40'GP/40'HC/40'HR/45'
 *   AC-AG   = FREEUSE 20'/40'GP/40'HC/40'HR/45'
 *   AH-AL   = OFFHIRE 20'/40'GP/40'HC/40'HR/45'
 *   AM      = T.TEUS (OUT)
 *   AN      = TOTAL BOX (OUT)
 *   AO      = TOTAL BOX (IN-OUT)
 *   AP-AT   = STOCK 20'/40'GP/40'HC/40'HR/45'
 *   AU      = T.TEUS (STOCK)
 *   AV      = TOTAL BOX (STOCK)
 *   AW-BA   = OPENING STOCK (20/40GP/40HC/40HR/45) — hidden, untuk referensi
 */
function buildCarrierSheet(
  wb: ExcelJS.Workbook,
  carrier: string,
  dataRows: DailyMovementRecord[],
  openingStock: ContainerCounts,
  periodLabel: string,
): void {
  const ws = wb.addWorksheet(carrier.substring(0, 31));

  // Column widths
  ws.columns = [
    { width: 13 },
    { width: 7 }, { width: 7 }, { width: 7 }, { width: 7 }, { width: 7 }, // IMP
    { width: 6 }, { width: 6 }, { width: 6 }, { width: 6 }, { width: 6 }, // OB
    { width: 6 }, { width: 6 }, { width: 6 }, { width: 6 }, { width: 6 }, // ON HIRE
    { width: 9 }, { width: 13 },
    { width: 7 }, { width: 7 }, { width: 7 }, { width: 7 }, { width: 7 }, // EXPORT
    { width: 7 }, { width: 7 }, { width: 7 }, { width: 7 }, { width: 7 }, // REPO
    { width: 6 }, { width: 6 }, { width: 6 }, { width: 6 }, { width: 6 }, // FREEUSE
    { width: 6 }, { width: 6 }, { width: 6 }, { width: 6 }, { width: 6 }, // OFFHIRE
    { width: 9 }, { width: 13 }, { width: 14 },
    { width: 8 }, { width: 8 }, { width: 8 }, { width: 8 }, { width: 8 }, // STOCK
    { width: 9 }, { width: 14 },
    { width: 8 }, { width: 8 }, { width: 8 }, { width: 8 }, { width: 8 }, // OPENING STOCK
  ];
  ws.getRow(1).height = 20;
  ws.getRow(2).height = 10;
  ws.getRow(3).height = 20;
  ws.getRow(4).height = 20;
  ws.getRow(5).height = 20;
  ws.getRow(6).height = 20;
  ws.getRow(7).height = 20;

  // Row 1: RECAPITULATION header (A1:BA1)
  ws.mergeCells(1, 1, 1, 53);
  styleHeader(ws.getCell(1, 1), "RECAPITULATION  EMPTY", COLORS.headerDarkBlue, true, "left");
  for (let c = 2; c <= 53; c++) {
    const cell = ws.getCell(1, c);
    cell.fill = argbFill(COLORS.headerDarkBlue);
    cell.border = THIN_BORDER;
  }

  // Row 2: blank

  // Row 3: Carrier title (A3:BA3)
  ws.mergeCells(3, 1, 3, 53);
  styleHeader(ws.getCell(3, 1), `${carrier} PERIODE ${periodLabel}`, COLORS.headerDarkBlue, true, "left");
  for (let c = 2; c <= 53; c++) {
    const cell = ws.getCell(3, c);
    cell.fill = argbFill(COLORS.headerDarkBlue);
    cell.border = THIN_BORDER;
  }

  // Row 4: Section headers
  // A: blank (date col)
  styleHeader(ws.getCell(4, 1), "", COLORS.dateCol);
  // IN section B-R (cols 2-18)
  ws.mergeCells(4, 2, 4, 18);
  styleHeader(ws.getCell(4, 2), `${carrier}  (IN)`, COLORS.inGreen, true);
  for (let c = 3; c <= 18; c++) { ws.getCell(4, c).fill = argbFill(COLORS.inGreen); ws.getCell(4, c).border = THIN_BORDER; }
  // OUT section S-AO (cols 19-41)
  ws.mergeCells(4, 19, 4, 41);
  styleHeader(ws.getCell(4, 19), `${carrier}  (OUT)`, COLORS.outBlue, true);
  for (let c = 20; c <= 41; c++) { ws.getCell(4, c).fill = argbFill(COLORS.outBlue); ws.getCell(4, c).border = THIN_BORDER; }
  // STOCK section AP-AV (cols 42-48)
  ws.mergeCells(4, 42, 4, 48);
  styleHeader(ws.getCell(4, 42), "STOCK", COLORS.stockGray, true);
  for (let c = 43; c <= 48; c++) { ws.getCell(4, c).fill = argbFill(COLORS.stockGray); ws.getCell(4, c).border = THIN_BORDER; }
  // Opening stock label AW-BA (cols 49-53) — header "STOCK [PREV MONTH]"
  ws.mergeCells(4, 49, 4, 53);
  const prevMonthLabel = `STOCK ${periodLabel.split(" ")[0] ?? "PREV"}`;
  styleHeader(ws.getCell(4, 49), prevMonthLabel, COLORS.stockGray, true);
  for (let c = 50; c <= 53; c++) { ws.getCell(4, c).fill = argbFill(COLORS.stockGray); ws.getCell(4, c).border = THIN_BORDER; }

  // Row 5: Movement type sub-headers
  styleHeader(ws.getCell(5, 1), "", COLORS.dateCol);
  const row5Groups: { label: string; start: number; span: number; color: string }[] = [
    { label: "IMP",     start: 2,  span: 5, color: COLORS.inGreen },
    { label: "OB",      start: 7,  span: 5, color: COLORS.inGreen },
    { label: "ON HIRE", start: 12, span: 5, color: COLORS.inGreen },
    { label: "",        start: 17, span: 1, color: COLORS.teuYellow },
    { label: "",        start: 18, span: 1, color: COLORS.totalOrange },
    { label: "EXPORT",  start: 19, span: 5, color: COLORS.outBlue },
    { label: "REPO",    start: 24, span: 5, color: COLORS.outBlue },
    { label: "FREEUSE", start: 29, span: 5, color: COLORS.outBlue },
    { label: "OFFHIRE", start: 34, span: 5, color: COLORS.outBlue },
    { label: "",        start: 39, span: 1, color: COLORS.teuYellow },
    { label: "",        start: 40, span: 1, color: COLORS.totalOrange },
    { label: "",        start: 41, span: 1, color: COLORS.totalOrange },
    { label: "STOCK",   start: 42, span: 5, color: COLORS.stockGray },
    { label: "",        start: 47, span: 1, color: COLORS.teuYellow },
    { label: "",        start: 48, span: 1, color: COLORS.totalOrange },
  ];
  for (const g of row5Groups) {
    if (g.span > 1) ws.mergeCells(5, g.start, 5, g.start + g.span - 1);
    styleHeader(ws.getCell(5, g.start), g.label, g.color, true);
    for (let i = 1; i < g.span; i++) { ws.getCell(5, g.start + i).fill = argbFill(g.color); ws.getCell(5, g.start + i).border = THIN_BORDER; }
  }
  // Opening stock col labels (row 5, cols 49-53)
  const osColLabels = [20, "40GP", "40HC", "40HR/FR/OT", 45] as (string | number)[];
  for (let i = 0; i < 5; i++) styleHeader(ws.getCell(5, 49 + i), osColLabels[i], COLORS.stockGray);

  // Row 6: Container type top-labels (20'/40' split across row 6-7)
  styleHeader(ws.getCell(6, 1), "DATED", COLORS.dateCol, true);
  const ctypes  = ["20'", "40' ", "", "", "45'"];
  const inStarts  = [2, 7, 12];
  const outStarts = [19, 24, 29, 34];
  for (const s of inStarts)  for (let i = 0; i < 5; i++) styleHeader(ws.getCell(6, s + i), ctypes[i], COLORS.inGreen);
  ws.mergeCells(6, 17, 7, 17); styleHeader(ws.getCell(6, 17), "T.TEUS",          COLORS.teuYellow, true);
  ws.mergeCells(6, 18, 7, 18); styleHeader(ws.getCell(6, 18), "TOTAL BOX (IN)",  COLORS.totalOrange, true);
  for (const s of outStarts) for (let i = 0; i < 5; i++) styleHeader(ws.getCell(6, s + i), ctypes[i], COLORS.outBlue);
  ws.mergeCells(6, 39, 7, 39); styleHeader(ws.getCell(6, 39), "T.TEUS",             COLORS.teuYellow, true);
  ws.mergeCells(6, 40, 7, 40); styleHeader(ws.getCell(6, 40), "TOTAL BOX (OUT)",    COLORS.totalOrange, true);
  ws.mergeCells(6, 41, 7, 41); styleHeader(ws.getCell(6, 41), "TOTAL BOX (IN-OUT)", COLORS.totalOrange, true);
  for (let i = 0; i < 5; i++) styleHeader(ws.getCell(6, 42 + i), ctypes[i], COLORS.stockGray);
  ws.mergeCells(6, 47, 7, 47); styleHeader(ws.getCell(6, 47), "T.TEUS",             COLORS.teuYellow, true);
  ws.mergeCells(6, 48, 7, 48); styleHeader(ws.getCell(6, 48), "TOTAL BOX (STOCK)",  COLORS.totalOrange, true);
  // Opening stock values in row 6 (cols 49-53) — same as template row 5 col 48-52
  const osVals = [openingStock["20"], openingStock["40GP"], openingStock["40HC"], openingStock["40HR"], openingStock["45"]];
  for (let i = 0; i < 5; i++) styleHeader(ws.getCell(6, 49 + i), osVals[i], COLORS.stockGray);

  // Row 7: Container sub-labels GP/HC/HR
  styleHeader(ws.getCell(7, 1), "", COLORS.dateCol);
  const ctypes2 = ["", "GP", "HC", "HR/FR/OT", ""];
  for (const s of inStarts)  for (let i = 0; i < 5; i++) styleHeader(ws.getCell(7, s + i), ctypes2[i], COLORS.inGreen);
  for (const s of outStarts) for (let i = 0; i < 5; i++) styleHeader(ws.getCell(7, s + i), ctypes2[i], COLORS.outBlue);
  for (let i = 0; i < 5; i++) styleHeader(ws.getCell(7, 42 + i), ctypes2[i], COLORS.stockGray);
  for (let i = 0; i < 5; i++) { ws.getCell(7, 49 + i).fill = argbFill(COLORS.stockGray); ws.getCell(7, 49 + i).border = THIN_BORDER; }

  // Helper: compute row values from a record
  function recToNums(rec: DailyMovementRecord) {
    const inC = {
      "20":   rec.inImport["20"]   + rec.inOB["20"]   + rec.inOnHire["20"],
      "40GP": rec.inImport["40GP"] + rec.inOB["40GP"] + rec.inOnHire["40GP"],
      "40HC": rec.inImport["40HC"] + rec.inOB["40HC"] + rec.inOnHire["40HC"],
      "40HR": rec.inImport["40HR"] + rec.inOB["40HR"] + rec.inOnHire["40HR"],
      "45":   rec.inImport["45"]   + rec.inOB["45"]   + rec.inOnHire["45"],
    };
    const outC = {
      "20":   rec.outExport["20"]   + rec.outRepo["20"]   + rec.outFreeUse["20"]   + rec.outOffHire["20"],
      "40GP": rec.outExport["40GP"] + rec.outRepo["40GP"] + rec.outFreeUse["40GP"] + rec.outOffHire["40GP"],
      "40HC": rec.outExport["40HC"] + rec.outRepo["40HC"] + rec.outFreeUse["40HC"] + rec.outOffHire["40HC"],
      "40HR": rec.outExport["40HR"] + rec.outRepo["40HR"] + rec.outFreeUse["40HR"] + rec.outOffHire["40HR"],
      "45":   rec.outExport["45"]   + rec.outRepo["45"]   + rec.outFreeUse["45"]   + rec.outOffHire["45"],
    };
    const teuIn    = inC["20"]  + (inC["40GP"]  + inC["40HC"]  + inC["40HR"])  * 2 + inC["45"]  * 2;
    const boxIn    = inC["20"]  + inC["40GP"]   + inC["40HC"]   + inC["40HR"]   + inC["45"];
    const teuOut   = outC["20"] + (outC["40GP"] + outC["40HC"] + outC["40HR"]) * 2 + outC["45"] * 2;
    const boxOut   = outC["20"] + outC["40GP"]  + outC["40HC"]  + outC["40HR"]  + outC["45"];
    const teuStock = rec.stock["20"] + (rec.stock["40GP"] + rec.stock["40HC"] + rec.stock["40HR"]) * 2 + rec.stock["45"] * 2;
    const boxStock = rec.stock["20"] + rec.stock["40GP"] + rec.stock["40HC"] + rec.stock["40HR"] + rec.stock["45"];
    return [
      rec.inImport["20"], rec.inImport["40GP"], rec.inImport["40HC"], rec.inImport["40HR"], rec.inImport["45"],
      rec.inOB["20"],     rec.inOB["40GP"],     rec.inOB["40HC"],     rec.inOB["40HR"],     rec.inOB["45"],
      rec.inOnHire["20"], rec.inOnHire["40GP"], rec.inOnHire["40HC"], rec.inOnHire["40HR"], rec.inOnHire["45"],
      teuIn, boxIn,
      rec.outExport["20"], rec.outExport["40GP"], rec.outExport["40HC"], rec.outExport["40HR"], rec.outExport["45"],
      rec.outRepo["20"],   rec.outRepo["40GP"],   rec.outRepo["40HC"],   rec.outRepo["40HR"],   rec.outRepo["45"],
      rec.outFreeUse["20"],rec.outFreeUse["40GP"],rec.outFreeUse["40HC"],rec.outFreeUse["40HR"],rec.outFreeUse["45"],
      rec.outOffHire["20"],rec.outOffHire["40GP"],rec.outOffHire["40HC"],rec.outOffHire["40HR"],rec.outOffHire["45"],
      teuOut, boxOut, boxIn + boxOut,
      rec.stock["20"], rec.stock["40GP"], rec.stock["40HC"], rec.stock["40HR"], rec.stock["45"],
      teuStock, boxStock,
    ]; // 47 numbers → cols 2..48
  }

  // Data rows starting at row 8
  const sortedRecs = [...dataRows].sort((a, b) => a.date.localeCompare(b.date));
  sortedRecs.forEach((rec, ri) => {
    const rowNum = 8 + ri;
    const bg = ri % 2 === 0 ? COLORS.dataEven : COLORS.dataOdd;
    styleData(ws.getCell(rowNum, 1), new Date(rec.date + "T00:00:00"), COLORS.dateCol, "DD-MMM-YY");
    const nums = recToNums(rec);
    for (let ci = 0; ci < nums.length; ci++) styleData(ws.getCell(rowNum, 2 + ci), nums[ci], bg);
  });

  // TOTAL MOVEMENT row
  const totalRowNum = 8 + sortedRecs.length;
  ws.getRow(totalRowNum).height = 20;

  // Aggregate totals
  const zero = { "20": 0, "40GP": 0, "40HC": 0, "40HR": 0, "45": 0 };
  const totRec: DailyMovementRecord = {
    id: "total", date: "", carrier,
    inImport:  { ...zero }, inOB:      { ...zero }, inOnHire:  { ...zero },
    outExport: { ...zero }, outRepo:   { ...zero }, outFreeUse:{ ...zero }, outOffHire:{ ...zero },
    stock:     { ...zero }, openingStock: { ...zero },
  };
  for (const rec of sortedRecs) {
    for (const k of ["20","40GP","40HC","40HR","45"] as const) {
      totRec.inImport[k]   += rec.inImport[k];
      totRec.inOB[k]       += rec.inOB[k];
      totRec.inOnHire[k]   += rec.inOnHire[k];
      totRec.outExport[k]  += rec.outExport[k];
      totRec.outRepo[k]    += rec.outRepo[k];
      totRec.outFreeUse[k] += rec.outFreeUse[k];
      totRec.outOffHire[k] += rec.outOffHire[k];
    }
  }
  // Stock for total row = last day stock
  if (sortedRecs.length > 0) {
    const last = sortedRecs[sortedRecs.length - 1];
    for (const k of ["20","40GP","40HC","40HR","45"] as const) totRec.stock[k] = last.stock[k];
  }
  const totalLabel = `TOTAL MOVEMENT ${periodLabel.split(" ")[0] ?? ""}`;
  styleHeader(ws.getCell(totalRowNum, 1), totalLabel, COLORS.totalOrange, true, "left");
  const totalNums = recToNums(totRec);
  for (let ci = 0; ci < totalNums.length; ci++) {
    styleData(ws.getCell(totalRowNum, 2 + ci), totalNums[ci], COLORS.totalOrange);
  }
}

/** Build the five monthly movement sections used by the SMRT summary template. */
function buildSummarySheet(wb: ExcelJS.Workbook, records: DailyMovementRecord[]): void {
  const summaryCarriers = [
    "SITC","CMA","HGL","INFINITY","ASL","WINFAST","SLA","UFC","SITC COWIN",
    "MAP","BSL","QINGDAO","YASUDA","SQIL","JCCL","MTSN","VSB","HGCL","WHL",
    "FCL","SNG","ICON","VAST","LX PANTOS","SAFETRANS","MUSKAN","MAXON","MWN",
    "CARU","FDL","OZTL","TSLINE","HMKL","LKA","KCA-OVP","SEALEAD","MOHILL",
    "CAI","TIL","TGL","NOBEL","KCA","DHC","CULINES","SGMW","EW","APL","TCLC",
  ];

  const carrierAliases: Record<string, string> = {
    INFINITY: "INF",
    QINGDAO: "QINGDAO HLT",
    "LX PANTOS": "LX",
    HMKL: "HKML",
    MOHILL: "MHL",
  };
  // Update worksheet cell values directly so the template's styles and chart parts survive.
  type MovementField =
    | "inImport" | "inOB" | "inOnHire"
    | "outExport" | "outRepo" | "outFreeUse" | "outOffHire";
  const blocks: {
    inLabel: string;
    outLabel?: string;
    inFields?: MovementField[];
    outFields: MovementField[];
    carrierWidth: 3 | 6;
  }[] = [
    { inLabel: "Lolo In", outLabel: "Lolo Out", inFields: ["inImport"], outFields: ["outExport"], carrierWidth: 6 },
    { inLabel: "REPO In", outLabel: "REPO Out", inFields: ["inOB"], outFields: ["outRepo"], carrierWidth: 6 },
    { inLabel: "ONHIRE", outLabel: "OFFHIRE", inFields: ["inOnHire"], outFields: ["outOffHire"], carrierWidth: 6 },
    { inLabel: "FREE USE", outFields: ["outFreeUse"], carrierWidth: 3 },
    {
      inLabel: "TOTAL IN",
      outLabel: "TOTAL OUT",
      inFields: ["inImport", "inOB", "inOnHire"],
      outFields: ["outExport", "outRepo", "outFreeUse", "outOffHire"],
      carrierWidth: 6,
    },
  ];

  const byMonth = new Map<string, DailyMovementRecord[]>();
  for (const r of records) {
    const ym = r.date.substring(0, 7);
    if (!byMonth.has(ym)) byMonth.set(ym, []);
    byMonth.get(ym)!.push(r);
  }

  const recordMonths = [...byMonth.keys()].sort();
  const periods: string[] = [];
  if (recordMonths.length === 0) {
    for (let month = 1; month <= 11; month++) periods.push(`2026-${String(month).padStart(2, "0")}`);
  } else {
    const firstYear = Number(recordMonths[0].slice(0, 4));
    const lastYear = Number(recordMonths[recordMonths.length - 1].slice(0, 4));
    const lastMonth = Number(recordMonths[recordMonths.length - 1].slice(5, 7));
    for (let year = firstYear; year <= lastYear; year++) {
      const monthLimit = year === lastYear ? lastMonth : 12;
      for (let month = 1; month <= monthLimit; month++) {
        periods.push(`${year}-${String(month).padStart(2, "0")}`);
      }
    }
  }

  const ws = wb.addWorksheet("Summary-movement");
  ws.getColumn(2).width = 8;  // Year
  ws.getColumn(3).width = 12; // Month
  const lastColumn = Math.max(...blocks.map(block => 3 + summaryCarriers.length * block.carrierWidth + (block.carrierWidth === 6 ? 6 : 35)));
  for (let column = 4; column <= lastColumn; column++) ws.getColumn(column).width = 7;
  ws.getRow(1).height = 10;

  const sumFields = (source: DailyMovementRecord[], fields: MovementField[]): ContainerCounts => {
    let total = { ...ZERO_COUNTS };
    for (const record of source) {
      for (const field of fields) total = addCounts(total, record[field]);
    }
    return total;
  };
  const toSummaryCounts = (counts: ContainerCounts): [number, number, number] => [
    counts["20"],
    counts["40GP"] + counts["40HC"] + counts["40HR"],
    counts["45"],
  ];
  const totalBox = (counts: ContainerCounts) => calcTotalBox(counts);
  const totalTeu = (counts: ContainerCounts) => calcTEU(counts);

  let headerRow = 20;
  const sectionGaps = [2, 2, 1, 2];
  blocks.forEach((block, blockIndex) => {
    const dataStartRow = headerRow + 3;
    const bgHeader = COLORS.headerDarkBlue;
    const groupWidth = block.carrierWidth;
    const carrierEndColumn = 3 + summaryCarriers.length * groupWidth;
    const totalStartColumn = carrierEndColumn + 1;

    ws.mergeCells(headerRow, 2, headerRow, 3);
    styleHeader(ws.getCell(headerRow, 2), "Period", bgHeader, true);
    ws.getCell(headerRow, 3).fill = argbFill(bgHeader);
    ws.getCell(headerRow, 3).border = THIN_BORDER;
    styleHeader(ws.getCell(headerRow + 1, 2), "Year", bgHeader, true);
    styleHeader(ws.getCell(headerRow + 1, 3), "Month", bgHeader, true);
    ws.getRow(headerRow).height = 24;
    ws.getRow(headerRow + 1).height = 20;
    ws.getRow(headerRow + 2).height = 20;

    summaryCarriers.forEach((carrier, carrierIndex) => {
      const startColumn = 4 + carrierIndex * groupWidth;
      ws.mergeCells(headerRow, startColumn, headerRow, startColumn + groupWidth - 1);
      styleHeader(ws.getCell(headerRow, startColumn), carrier, bgHeader, true);
      for (let i = 1; i < groupWidth; i++) {
        ws.getCell(headerRow, startColumn + i).fill = argbFill(bgHeader);
        ws.getCell(headerRow, startColumn + i).border = THIN_BORDER;
      }

      if (block.outLabel) {
        ws.mergeCells(headerRow + 1, startColumn, headerRow + 1, startColumn + 2);
        styleHeader(ws.getCell(headerRow + 1, startColumn), block.inLabel, COLORS.inGreen, true);
        for (let i = 1; i < 3; i++) {
          ws.getCell(headerRow + 1, startColumn + i).fill = argbFill(COLORS.inGreen);
          ws.getCell(headerRow + 1, startColumn + i).border = THIN_BORDER;
        }
        ws.mergeCells(headerRow + 1, startColumn + 3, headerRow + 1, startColumn + 5);
        styleHeader(ws.getCell(headerRow + 1, startColumn + 3), block.outLabel, COLORS.outBlue, true);
        for (let i = 4; i < 6; i++) {
          ws.getCell(headerRow + 1, startColumn + i).fill = argbFill(COLORS.outBlue);
          ws.getCell(headerRow + 1, startColumn + i).border = THIN_BORDER;
        }
        for (let i = 0; i < 3; i++) {
          styleHeader(ws.getCell(headerRow + 2, startColumn + i), ["20'", "40'", "45'"][i], COLORS.inGreen);
          styleHeader(ws.getCell(headerRow + 2, startColumn + i + 3), ["20'", "40'", "45'"][i], COLORS.outBlue);
        }
      } else {
        ws.mergeCells(headerRow + 1, startColumn, headerRow + 1, startColumn + 2);
        styleHeader(ws.getCell(headerRow + 1, startColumn), block.inLabel, COLORS.outBlue, true);
        for (let i = 1; i < 3; i++) {
          ws.getCell(headerRow + 1, startColumn + i).fill = argbFill(COLORS.outBlue);
          ws.getCell(headerRow + 1, startColumn + i).border = THIN_BORDER;
        }
        for (let i = 0; i < 3; i++) {
          styleHeader(ws.getCell(headerRow + 2, startColumn + i), ["20'", "40'", "45'"][i], COLORS.outBlue);
        }
      }
    });

    if (groupWidth === 6) {
      ws.mergeCells(headerRow, totalStartColumn, headerRow, totalStartColumn + 2);
      styleHeader(ws.getCell(headerRow, totalStartColumn), "Total (Box)", COLORS.totalOrange, true);
      ws.mergeCells(headerRow, totalStartColumn + 3, headerRow, totalStartColumn + 5);
      styleHeader(ws.getCell(headerRow, totalStartColumn + 3), "Total (TEU)", COLORS.teuYellow, true);
      for (let i = 1; i < 3; i++) {
        ws.getCell(headerRow, totalStartColumn + i).fill = argbFill(COLORS.totalOrange);
        ws.getCell(headerRow, totalStartColumn + i).border = THIN_BORDER;
        ws.getCell(headerRow, totalStartColumn + 3 + i).fill = argbFill(COLORS.teuYellow);
        ws.getCell(headerRow, totalStartColumn + 3 + i).border = THIN_BORDER;
      }
      for (let i = 0; i < 3; i++) {
        styleHeader(ws.getCell(headerRow + 1, totalStartColumn + i), ["IN", "OUT", "TOTAL"][i], COLORS.totalOrange, true);
        styleHeader(ws.getCell(headerRow + 1, totalStartColumn + 3 + i), ["IN", "OUT", "TOTAL"][i], COLORS.teuYellow, true);
      }
    } else {
      styleHeader(ws.getCell(headerRow, totalStartColumn), "Total (Box)", COLORS.totalOrange, true);
      styleHeader(ws.getCell(headerRow, totalStartColumn + 33), "Total (TEU)", COLORS.teuYellow, true);
      styleHeader(ws.getCell(headerRow + 1, totalStartColumn), "FREE USE", COLORS.totalOrange, true);
      styleHeader(ws.getCell(headerRow + 1, totalStartColumn + 33), "FREE USE", COLORS.teuYellow, true);
      styleHeader(ws.getCell(headerRow + 2, totalStartColumn), "BOX", COLORS.totalOrange);
      styleHeader(ws.getCell(headerRow + 2, totalStartColumn + 33), "TEU", COLORS.teuYellow);
    }

    periods.forEach((ym, periodIndex) => {
      const rowNumber = dataStartRow + periodIndex;
      const bg = periodIndex % 2 === 0 ? COLORS.dataEven : COLORS.dataOdd;
      const [yearText, monthText] = ym.split("-");
      const year = Number(yearText);
      const month = Number(monthText);
      styleData(ws.getCell(rowNumber, 2), year, bg);
      styleData(ws.getCell(rowNumber, 3), new Date(year, month, 0), bg, "DD-MMM-YY");

      const monthRecords = byMonth.get(ym) ?? [];
      let totalInCounts = { ...ZERO_COUNTS };
      let totalOutCounts = { ...ZERO_COUNTS };

      summaryCarriers.forEach((displayName, carrierIndex) => {
        const carrierName = carrierAliases[displayName] ?? displayName;
        const carrierRecords = monthRecords.filter(record => record.carrier === carrierName);
        const inCounts = block.inFields ? sumFields(carrierRecords, block.inFields) : { ...ZERO_COUNTS };
        const outCounts = sumFields(carrierRecords, block.outFields);
        totalInCounts = addCounts(totalInCounts, inCounts);
        totalOutCounts = addCounts(totalOutCounts, outCounts);
        const startColumn = 4 + carrierIndex * groupWidth;
        const outValues = toSummaryCounts(outCounts);

        if (block.outLabel) {
          const inValues = toSummaryCounts(inCounts);
          for (let i = 0; i < 3; i++) {
            styleData(ws.getCell(rowNumber, startColumn + i), inValues[i], bg);
            styleData(ws.getCell(rowNumber, startColumn + i + 3), outValues[i], bg);
          }
        } else {
          for (let i = 0; i < 3; i++) styleData(ws.getCell(rowNumber, startColumn + i), outValues[i], bg);
        }
      });

      if (groupWidth === 6) {
        const boxIn = totalBox(totalInCounts);
        const boxOut = totalBox(totalOutCounts);
        const teuIn = totalTeu(totalInCounts);
        const teuOut = totalTeu(totalOutCounts);
        for (const [offset, value, fill] of [
          [0, boxIn, COLORS.inGreen],
          [1, boxOut, COLORS.outBlue],
          [2, boxIn + boxOut, COLORS.totalOrange],
          [3, teuIn, COLORS.inGreen],
          [4, teuOut, COLORS.outBlue],
          [5, teuIn + teuOut, COLORS.teuYellow],
        ] as const) {
          styleData(ws.getCell(rowNumber, totalStartColumn + offset), value, fill);
        }
      } else if (groupWidth === 3) {
        const totalFreeUse = sumFields(monthRecords, block.outFields);
        styleData(ws.getCell(rowNumber, totalStartColumn), totalBox(totalFreeUse), COLORS.totalOrange);
        styleData(ws.getCell(rowNumber, totalStartColumn + 33), totalTeu(totalFreeUse), COLORS.teuYellow);
      }
    });

    if (blockIndex < sectionGaps.length) {
      headerRow = dataStartRow + periods.length + sectionGaps[blockIndex];
    }
  });
}

/**
 * Bangun sheet SUMMARY-Details — SATU BARIS PER CARRIER (bukan per tanggal),
 * menampilkan total movement bulan ini per carrier.
 * Identik dengan template: kolom sama dengan carrier sheet, row = per carrier.
 */
function buildDetailsSheet(wb: ExcelJS.Workbook, records: DailyMovementRecord[]): void {
  // Order carrier persis sesuai template SUMMARY-Details
  const detailsCarriers = [
    "SITC","CMA","HGL","WINFAST","UFC","INF","YASUDA","ASL","SITC COWIN",
    "BSL","MAP","QINGDAO HLT","SQIL","SLA","JCCL","MTSN","VSB","HGCL",
    "WHL","FCL","SNG","ICON","VAST","LX","SAFETRANS","MUSKAN","MAXON",
    "CARU","FDL","OZTL","TSLINE","HKML","LKA","KCA-OVP","CAI","SEALEAD",
    "TIL","MHL","TGL","MWN","KCA","DHC","CULINES","APL","NOBEL","SGMW","EW","TCLC",
  ];

  // Determine period label from records
  const months = [...new Set(records.map(r => r.date.substring(0, 7)))].sort();
  const latestMonth = months[months.length - 1] ?? "";
  const [lyr, lmo] = latestMonth.split("-");
  const moNames = ["JANUARY","FEBRUARY","MARCH","APRIL","MAY","JUNE",
                   "JULY","AUGUST","SEPTEMBER","OCTOBER","NOVEMBER","DECEMBER"];
  const moName = lmo ? (moNames[Number(lmo) - 1] ?? "") : "";
  const periodTitle = `DAILY SUMMARY MOVEMENT ON ${moName} ${lyr ?? ""}`.trim();

  const ws = wb.addWorksheet("SUMMARY-Details");
  ws.columns = [{ width: 15 }, ...Array(47).fill({ width: 8 })];
  ws.getRow(1).height = 20;
  ws.getRow(2).height = 10;
  ws.getRow(3).height = 20;
  ws.getRow(4).height = 20;
  ws.getRow(5).height = 20;
  ws.getRow(6).height = 20;
  ws.getRow(7).height = 20;

  // Row 1: RECAPITULATION
  ws.mergeCells(1, 1, 1, 48);
  styleHeader(ws.getCell(1, 1), "RECAPITULATION  EMPTY", COLORS.headerDarkBlue, true, "left");
  for (let c = 2; c <= 48; c++) { ws.getCell(1, c).fill = argbFill(COLORS.headerDarkBlue); ws.getCell(1, c).border = THIN_BORDER; }

  // Row 3: title
  ws.mergeCells(3, 1, 3, 48);
  styleHeader(ws.getCell(3, 1), periodTitle, COLORS.headerDarkBlue, true, "left");
  for (let c = 2; c <= 48; c++) { ws.getCell(3, c).fill = argbFill(COLORS.headerDarkBlue); ws.getCell(3, c).border = THIN_BORDER; }

  // Row 4: (IN) / (OUT) / (STOCK) section headers
  styleHeader(ws.getCell(4, 1), "", COLORS.dateCol);
  ws.mergeCells(4, 2, 4, 18);
  styleHeader(ws.getCell(4, 2), "(IN)", COLORS.inGreen, true);
  for (let c = 3; c <= 18; c++) { ws.getCell(4, c).fill = argbFill(COLORS.inGreen); ws.getCell(4, c).border = THIN_BORDER; }
  ws.mergeCells(4, 19, 4, 41);
  styleHeader(ws.getCell(4, 19), "(OUT)", COLORS.outBlue, true);
  for (let c = 20; c <= 41; c++) { ws.getCell(4, c).fill = argbFill(COLORS.outBlue); ws.getCell(4, c).border = THIN_BORDER; }
  ws.mergeCells(4, 42, 4, 48);
  styleHeader(ws.getCell(4, 42), "  (STOCK)", COLORS.stockGray, true);
  for (let c = 43; c <= 48; c++) { ws.getCell(4, c).fill = argbFill(COLORS.stockGray); ws.getCell(4, c).border = THIN_BORDER; }

  // Row 5: movement sub-headers
  styleHeader(ws.getCell(5, 1), "", COLORS.dateCol);
  const detRow5: { label: string; start: number; span: number; color: string }[] = [
    { label: "IMPORT",             start: 2,  span: 5, color: COLORS.inGreen },
    { label: "OB",                 start: 7,  span: 5, color: COLORS.inGreen },
    { label: "ONHIRE",             start: 12, span: 5, color: COLORS.inGreen },
    { label: "",                   start: 17, span: 1, color: COLORS.teuYellow },
    { label: "",                   start: 18, span: 1, color: COLORS.totalOrange },
    { label: "EXPORT",             start: 19, span: 5, color: COLORS.outBlue },
    { label: "REPO",               start: 24, span: 5, color: COLORS.outBlue },
    { label: "FREEUSE",            start: 29, span: 5, color: COLORS.outBlue },
    { label: "OFFHIRE",            start: 34, span: 5, color: COLORS.outBlue },
    { label: "",                   start: 39, span: 1, color: COLORS.teuYellow },
    { label: "",                   start: 40, span: 1, color: COLORS.totalOrange },
    { label: "",                   start: 41, span: 1, color: COLORS.totalOrange },
    { label: "STOCK",              start: 42, span: 5, color: COLORS.stockGray },
    { label: "",                   start: 47, span: 1, color: COLORS.teuYellow },
    { label: "",                   start: 48, span: 1, color: COLORS.totalOrange },
  ];
  for (const g of detRow5) {
    if (g.span > 1) ws.mergeCells(5, g.start, 5, g.start + g.span - 1);
    styleHeader(ws.getCell(5, g.start), g.label, g.color, true);
    for (let i = 1; i < g.span; i++) { ws.getCell(5, g.start + i).fill = argbFill(g.color); ws.getCell(5, g.start + i).border = THIN_BORDER; }
  }

  // Row 6: container type top labels
  styleHeader(ws.getCell(6, 1), "DATED", COLORS.dateCol, true);
  const ctypes  = ["20'", "40'", "", "", "45' "];
  const detInStarts  = [2, 7, 12];
  const detOutStarts = [19, 24, 29, 34];
  for (const s of detInStarts)  for (let i = 0; i < 5; i++) styleHeader(ws.getCell(6, s + i), ctypes[i], COLORS.inGreen);
  ws.mergeCells(6, 17, 7, 17); styleHeader(ws.getCell(6, 17), "T.TEUS",             COLORS.teuYellow, true);
  ws.mergeCells(6, 18, 7, 18); styleHeader(ws.getCell(6, 18), "TOTAL BOX (IN)",     COLORS.totalOrange, true);
  for (const s of detOutStarts) for (let i = 0; i < 5; i++) styleHeader(ws.getCell(6, s + i), ctypes[i], COLORS.outBlue);
  ws.mergeCells(6, 39, 7, 39); styleHeader(ws.getCell(6, 39), "T.TEUS",             COLORS.teuYellow, true);
  ws.mergeCells(6, 40, 7, 40); styleHeader(ws.getCell(6, 40), "TOTAL BOX (OUT)",    COLORS.totalOrange, true);
  ws.mergeCells(6, 41, 7, 41); styleHeader(ws.getCell(6, 41), "TOTAL BOX (IN-OUT)", COLORS.totalOrange, true);
  for (let i = 0; i < 5; i++) styleHeader(ws.getCell(6, 42 + i), ctypes[i], COLORS.stockGray);
  ws.mergeCells(6, 47, 7, 47); styleHeader(ws.getCell(6, 47), "T.TEUS",             COLORS.teuYellow, true);
  ws.mergeCells(6, 48, 7, 48); styleHeader(ws.getCell(6, 48), "TOTAL BOX (STOCK)",  COLORS.totalOrange, true);

  // Row 7: sub-labels GP/HC/HR
  styleHeader(ws.getCell(7, 1), "", COLORS.dateCol);
  const ctypes2 = ["", "GP", "HC", "HR/FR/OT", ""];
  for (const s of detInStarts)  for (let i = 0; i < 5; i++) styleHeader(ws.getCell(7, s + i), ctypes2[i], COLORS.inGreen);
  for (const s of detOutStarts) for (let i = 0; i < 5; i++) styleHeader(ws.getCell(7, s + i), ctypes2[i], COLORS.outBlue);
  for (let i = 0; i < 5; i++) styleHeader(ws.getCell(7, 42 + i), ctypes2[i], COLORS.stockGray);

  // Aggregate records per carrier (sum all days)
  function aggCarrier(carrierName: string): DailyMovementRecord {
    const zero = { "20": 0, "40GP": 0, "40HC": 0, "40HR": 0, "45": 0 };
    const agg: DailyMovementRecord = {
      id: carrierName, date: "", carrier: carrierName,
      inImport: { ...zero }, inOB: { ...zero }, inOnHire: { ...zero },
      outExport: { ...zero }, outRepo: { ...zero }, outFreeUse: { ...zero }, outOffHire: { ...zero },
      stock: { ...zero }, openingStock: { ...zero },
    };
    const recs = records.filter(r => r.carrier === carrierName);
    for (const r of recs) {
      for (const k of ["20","40GP","40HC","40HR","45"] as const) {
        agg.inImport[k]   += r.inImport[k];
        agg.inOB[k]       += r.inOB[k];
        agg.inOnHire[k]   += r.inOnHire[k];
        agg.outExport[k]  += r.outExport[k];
        agg.outRepo[k]    += r.outRepo[k];
        agg.outFreeUse[k] += r.outFreeUse[k];
        agg.outOffHire[k] += r.outOffHire[k];
      }
    }
    // Stock = last day's stock for this carrier
    const sorted = recs.sort((a, b) => b.date.localeCompare(a.date));
    if (sorted.length > 0) {
      for (const k of ["20","40GP","40HC","40HR","45"] as const) agg.stock[k] = sorted[0].stock[k];
    }
    return agg;
  }

  function recToNums(rec: DailyMovementRecord): number[] {
    const inC = {
      "20":   rec.inImport["20"]   + rec.inOB["20"]   + rec.inOnHire["20"],
      "40GP": rec.inImport["40GP"] + rec.inOB["40GP"] + rec.inOnHire["40GP"],
      "40HC": rec.inImport["40HC"] + rec.inOB["40HC"] + rec.inOnHire["40HC"],
      "40HR": rec.inImport["40HR"] + rec.inOB["40HR"] + rec.inOnHire["40HR"],
      "45":   rec.inImport["45"]   + rec.inOB["45"]   + rec.inOnHire["45"],
    };
    const outC = {
      "20":   rec.outExport["20"]   + rec.outRepo["20"]   + rec.outFreeUse["20"]   + rec.outOffHire["20"],
      "40GP": rec.outExport["40GP"] + rec.outRepo["40GP"] + rec.outFreeUse["40GP"] + rec.outOffHire["40GP"],
      "40HC": rec.outExport["40HC"] + rec.outRepo["40HC"] + rec.outFreeUse["40HC"] + rec.outOffHire["40HC"],
      "40HR": rec.outExport["40HR"] + rec.outRepo["40HR"] + rec.outFreeUse["40HR"] + rec.outOffHire["40HR"],
      "45":   rec.outExport["45"]   + rec.outRepo["45"]   + rec.outFreeUse["45"]   + rec.outOffHire["45"],
    };
    const teuIn    = inC["20"]  + (inC["40GP"]  + inC["40HC"]  + inC["40HR"])  * 2 + inC["45"]  * 2;
    const boxIn    = inC["20"]  + inC["40GP"]   + inC["40HC"]   + inC["40HR"]   + inC["45"];
    const teuOut   = outC["20"] + (outC["40GP"] + outC["40HC"] + outC["40HR"]) * 2 + outC["45"] * 2;
    const boxOut   = outC["20"] + outC["40GP"]  + outC["40HC"]  + outC["40HR"]  + outC["45"];
    const teuStock = rec.stock["20"] + (rec.stock["40GP"] + rec.stock["40HC"] + rec.stock["40HR"]) * 2 + rec.stock["45"] * 2;
    const boxStock = rec.stock["20"] + rec.stock["40GP"] + rec.stock["40HC"] + rec.stock["40HR"] + rec.stock["45"];
    return [
      rec.inImport["20"], rec.inImport["40GP"], rec.inImport["40HC"], rec.inImport["40HR"], rec.inImport["45"],
      rec.inOB["20"],     rec.inOB["40GP"],     rec.inOB["40HC"],     rec.inOB["40HR"],     rec.inOB["45"],
      rec.inOnHire["20"], rec.inOnHire["40GP"], rec.inOnHire["40HC"], rec.inOnHire["40HR"], rec.inOnHire["45"],
      teuIn, boxIn,
      rec.outExport["20"], rec.outExport["40GP"], rec.outExport["40HC"], rec.outExport["40HR"], rec.outExport["45"],
      rec.outRepo["20"],   rec.outRepo["40GP"],   rec.outRepo["40HC"],   rec.outRepo["40HR"],   rec.outRepo["45"],
      rec.outFreeUse["20"],rec.outFreeUse["40GP"],rec.outFreeUse["40HC"],rec.outFreeUse["40HR"],rec.outFreeUse["45"],
      rec.outOffHire["20"],rec.outOffHire["40GP"],rec.outOffHire["40HC"],rec.outOffHire["40HR"],rec.outOffHire["45"],
      teuOut, boxOut, boxIn + boxOut,
      rec.stock["20"], rec.stock["40GP"], rec.stock["40HC"], rec.stock["40HR"], rec.stock["45"],
      teuStock, boxStock,
    ];
  }

  // Data rows — one row per carrier
  detailsCarriers.forEach((carrierName, ri) => {
    const rowNum = 8 + ri;
    const bg = ri % 2 === 0 ? COLORS.dataEven : COLORS.dataOdd;
    const agg = aggCarrier(carrierName);
    // Col A = carrier name (instead of date)
    styleData(ws.getCell(rowNum, 1), carrierName, COLORS.dateCol);
    const nums = recToNums(agg);
    for (let ci = 0; ci < nums.length; ci++) styleData(ws.getCell(rowNum, 2 + ci), nums[ci], bg);
  });

  // TOTAL MOVEMENT row
  const totalRowNum = 8 + detailsCarriers.length;
  const totalLabel = ` TOTAL MOVEMENT ${moName}`;
  const totAgg = aggCarrier("__ALL__");
  // Build a combined total across all carriers
  for (const c of detailsCarriers) {
    const a = aggCarrier(c);
    for (const k of ["20","40GP","40HC","40HR","45"] as const) {
      totAgg.inImport[k]   += a.inImport[k];
      totAgg.inOB[k]       += a.inOB[k];
      totAgg.inOnHire[k]   += a.inOnHire[k];
      totAgg.outExport[k]  += a.outExport[k];
      totAgg.outRepo[k]    += a.outRepo[k];
      totAgg.outFreeUse[k] += a.outFreeUse[k];
      totAgg.outOffHire[k] += a.outOffHire[k];
      totAgg.stock[k]      += a.stock[k];
    }
  }
  styleHeader(ws.getCell(totalRowNum, 1), totalLabel, COLORS.totalOrange, true, "left");
  const totalNums = recToNums(totAgg);
  for (let ci = 0; ci < totalNums.length; ci++) {
    styleData(ws.getCell(totalRowNum, 2 + ci), totalNums[ci], COLORS.totalOrange);
  }
}

// ── Trigger Excel download via browser anchor ──────────────────
async function triggerDownload(wb: ExcelJS.Workbook, filename: string): Promise<void> {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function getPeriodLabel(records: DailyMovementRecord[]): string {
  const latestDate = records.reduce((latest, record) => record.date > latest ? record.date : latest, "");
  const [year, month] = latestDate.split("-");
  const monthNames = [
    "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE",
    "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER",
  ];
  return month && year ? `${monthNames[Number(month) - 1]} ${year}` : "NOVEMBER 2026";
}

function buildCalendarRecords(
  records: DailyMovementRecord[],
  carrier: string,
  period: string,
  openingStock: ContainerCounts,
): DailyMovementRecord[] {
  const [yearText, monthText] = period.split("-");
  const year = Number(yearText);
  const month = Number(monthText);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return records;

  const recordsByDate = new Map(records.map(record => [record.date, record]));
  const daysInMonth = new Date(year, month, 0).getDate();
  const dailyRecords: DailyMovementRecord[] = [];

  for (let day = 1; day <= daysInMonth; day++) {
    const date = `${yearText}-${monthText}-${String(day).padStart(2, "0")}`;
    const existing = recordsByDate.get(date);
    dailyRecords.push(existing ? { ...existing, openingStock: { ...openingStock } } : {
      id: `${carrier}-${date}`,
      date,
      carrier,
      inImport: { ...ZERO_COUNTS },
      inOB: { ...ZERO_COUNTS },
      inOnHire: { ...ZERO_COUNTS },
      outExport: { ...ZERO_COUNTS },
      outRepo: { ...ZERO_COUNTS },
      outFreeUse: { ...ZERO_COUNTS },
      outOffHire: { ...ZERO_COUNTS },
      stock: { ...ZERO_COUNTS },
      openingStock: { ...openingStock },
    });
  }

  return calculateStockRecords(dailyRecords);
}

type MovementField =
  | "inImport" | "inOB" | "inOnHire"
  | "outExport" | "outRepo" | "outFreeUse" | "outOffHire";

const COUNT_KEYS = ["20", "40GP", "40HC", "40HR", "45"] as const;

function excelColumnName(column: number): string {
  let value = column;
  let name = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}

function createMovementNumbers(
  records: DailyMovementRecord[],
  carrier: string | undefined,
  stock: ContainerCounts,
): number[] {
  const movement = { ...ZERO_COUNTS };
  const fieldNames: MovementField[] = [
    "inImport", "inOB", "inOnHire", "outExport", "outRepo", "outFreeUse", "outOffHire",
  ];
  const totals = Object.fromEntries(fieldNames.map(field => [field, { ...ZERO_COUNTS }])) as Record<MovementField, ContainerCounts>;
  for (const record of records) {
    if (carrier && record.carrier !== carrier) continue;
    for (const field of fieldNames) {
      for (const key of COUNT_KEYS) {
        totals[field][key] += record[field][key];
      }
    }
  }
  const inCounts = { ...movement };
  const outCounts = { ...movement };
  for (const field of ["inImport", "inOB", "inOnHire"] as const) {
    for (const key of COUNT_KEYS) inCounts[key] += totals[field][key];
  }
  for (const field of ["outExport", "outRepo", "outFreeUse", "outOffHire"] as const) {
    for (const key of COUNT_KEYS) outCounts[key] += totals[field][key];
  }
  const teu = (counts: ContainerCounts) =>
    counts["20"] + (counts["40GP"] + counts["40HC"] + counts["40HR"]) * 2 + counts["45"] * 2;
  const box = (counts: ContainerCounts) =>
    counts["20"] + counts["40GP"] + counts["40HC"] + counts["40HR"] + counts["45"];
  return [
    ...COUNT_KEYS.map(key => totals.inImport[key]),
    ...COUNT_KEYS.map(key => totals.inOB[key]),
    ...COUNT_KEYS.map(key => totals.inOnHire[key]),
    teu(inCounts), box(inCounts),
    ...COUNT_KEYS.map(key => totals.outExport[key]),
    ...COUNT_KEYS.map(key => totals.outRepo[key]),
    ...COUNT_KEYS.map(key => totals.outFreeUse[key]),
    ...COUNT_KEYS.map(key => totals.outOffHire[key]),
    teu(outCounts), box(outCounts), box(inCounts) + box(outCounts),
    ...COUNT_KEYS.map(key => stock[key]), teu(stock), box(stock),
  ];
}

async function getWorksheetPaths(zip: JSZip): Promise<Map<string, string>> {
  const workbook = zip.file("xl/workbook.xml");
  const relationships = zip.file("xl/_rels/workbook.xml.rels");
  if (!workbook || !relationships) throw new Error("Struktur worksheet template tidak valid.");
  const [workbookXml, relationshipsXml] = await Promise.all([
    workbook.async("string"),
    relationships.async("string"),
  ]);
  const targets = new Map<string, string>();
  for (const match of relationshipsXml.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const id = match[1].match(/\bId="([^"]+)"/)?.[1];
    const target = match[1].match(/\bTarget="([^"]+)"/)?.[1];
    if (!id || !target) continue;
    const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
    targets.set(id, path.replace(/\\/g, "/"));
  }
  const paths = new Map<string, string>();
  for (const match of workbookXml.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const name = match[1].match(/\bname="([^"]+)"/)?.[1];
    const relationshipId = match[1].match(/\br:id="([^"]+)"/)?.[1];
    const path = relationshipId ? targets.get(relationshipId) : undefined;
    if (name && path) paths.set(name, path);
  }
  return paths;
}

function patchWorksheetXml(xml: string, changes: Map<string, string | number>): string {
  const rowChanges = new Map<number, Map<string, string | number>>();
  for (const [address, value] of changes) {
    const match = address.match(/^([A-Z]+)(\d+)$/);
    if (!match) throw new Error(`Cell Excel tidak valid: ${address}`);
    const row = Number(match[2]);
    const values = rowChanges.get(row) ?? new Map<string, string | number>();
    values.set(address, value);
    rowChanges.set(row, values);
  }
  let sourceXml = xml;
  const existingRows = new Set([...sourceXml.matchAll(/<row\b[^>]*\br="(\d+)"/g)].map(match => Number(match[1])));
  for (const row of [...rowChanges.keys()].sort((a, b) => a - b)) {
    if (existingRows.has(row)) continue;
    const previousRow = [...existingRows].filter(existing => existing < row).sort((a, b) => b - a)[0];
    if (previousRow === undefined) throw new Error(`Baris ${row} tidak ditemukan pada template Excel.`);
    const previousXml = sourceXml.match(new RegExp(`<row\\b[^>]*\\br="${previousRow}"[^>]*>[\\s\\S]*?<\\/row>`))?.[0];
    if (!previousXml) throw new Error(`Format baris ${previousRow} tidak ditemukan pada template Excel.`);
    const nextXml = previousXml
      .replace(new RegExp(`(\\br=")${previousRow}("[^>]*>)`), `$1${row}$2`)
      .replace(new RegExp(`(\\br="[A-Z]+)${previousRow}("[ >])`, "g"), `$1${row}$2`);
    sourceXml = sourceXml.replace(previousXml, `${previousXml}${nextXml}`);
    existingRows.add(row);
  }
  const dimension = sourceXml.match(/<dimension\b[^>]*\bref="([^"]+)"/);
  if (dimension) {
    const endRow = Number(dimension[1].split(":").at(-1)?.match(/\d+$/)?.[0] ?? 0);
    const requiredEndRow = Math.max(endRow, ...rowChanges.keys());
    if (requiredEndRow > endRow) {
      const expanded = dimension[0].replace(/\d+(?=")/, String(requiredEndRow));
      sourceXml = sourceXml.replace(dimension[0], expanded);
    }
  }
  const changedRows = new Set<number>();
  const result = sourceXml.replace(/(<row\b[^>]*\br="(\d+)"[^>]*>)([\s\S]*?)(<\/row>)/g, (rowXml, opening, rowText, body, closing) => {
    const rowNumber = Number(rowText);
    const values = rowChanges.get(rowNumber);
    if (!values) return rowXml;
    changedRows.add(rowNumber);
    const cells = new Map<string, { column: number; xml: string }>();
    const rest = body.replace(/<c\b([^>]*\br="([A-Z]+)(\d+)"[^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g, (
      _cell: string,
      attributes: string,
      columnName: string,
      cellRow: string,
      _inner: string | undefined,
    ) => {
      const address = `${columnName}${cellRow}`;
      const column = columnName.split("").reduce((total: number, letter: string) => total * 26 + letter.charCodeAt(0) - 64, 0);
      const value = values.get(address);
      cells.set(address, {
        column,
        xml: value === undefined ? _cell : makeCellXml(attributes, value),
      });
      return "";
    });
    for (const [address, value] of values) {
      if (cells.has(address)) continue;
      const columnName = address.match(/^[A-Z]+/)![0];
      const column = columnName.split("").reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0);
      const previousCell = [...sourceXml.matchAll(new RegExp(`<c\\b([^>]*\\br="${columnName}(\\d+)"[^>]*)(?:/?>)`, "g"))]
        .filter(match => Number(match[2]) < rowNumber)
        .sort((a, b) => Number(b[2]) - Number(a[2]))[0];
      const attributes = previousCell
        ? previousCell[1].replace(new RegExp(`\\br="${columnName}\\d+"`), `r="${address}"`)
        : ` r="${address}"`;
      cells.set(address, { column, xml: makeCellXml(attributes, value) });
    }
    const ordered = [...cells.values()].sort((a, b) => a.column - b.column).map(cell => cell.xml).join("");
    return `${opening}${ordered}${rest}${closing}`;
  });
  for (const row of rowChanges.keys()) {
    if (!changedRows.has(row)) throw new Error(`Baris ${row} tidak ditemukan pada template Excel.`);
  }
  return result;
}

function makeCellXml(attributes: string, value: string | number): string {
  const safeAttributes = attributes.replace(/\/\s*$/, "").replace(/\s+t="[^"]*"/g, "");
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Nilai angka Excel tidak valid.");
    return `<c${safeAttributes}><v>${value}</v></c>`;
  }
  const text = value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<c${safeAttributes} t="inlineStr"><is><t>${text}</t></is></c>`;
}

function findDateRows(xml: string): number[] {
  const dates: { row: number; serial: number }[] = [];
  for (const rowMatch of xml.matchAll(/<row\b[^>]*\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = Number(rowMatch[1]);
    const dateCell = rowMatch[2].match(new RegExp(`<c\\b[^>]*\\br="A${row}"[^>]*>[\\s\\S]*?<v>(\\d+(?:\\.\\d+)?)<\\/v>[\\s\\S]*?<\\/c>`));
    if (!dateCell) continue;
    const serial = Number(dateCell[1]);
    if (serial >= 40000 && serial <= 60000) dates.push({ row, serial });
  }
  return dates.sort((a, b) => a.serial - b.serial).map(date => date.row);
}

async function updateChartCaches(
  zip: JSZip,
  sheetPaths: Map<string, string>,
  changes: Map<string, Map<string, string | number>>,
  month: number,
): Promise<void> {
  const sourceRows = new Map([
    [33, 22 + month],
    [49, 38 + month],
    [65, 54 + month],
    [80, 69 + month],
    [96, 85 + month],
  ]);
  for (const [path, file] of Object.entries(zip.files)) {
    if (!/^xl\/charts\/chart\d+\.xml$/.test(path) || file.dir) continue;
    const chart = await file.async("string");
    const updated = chart.replace(/<c:ser\b[\s\S]*?<\/c:ser>/g, series => {
      const withCurrentPeriod = series.replace(/<c:f>([\s\S]*?)<\/c:f>/g, (formulaXml, formula: string) => {
        if (!/^(?:'Summary-movement'|Summary-movement)!/.test(formula)) return formulaXml;
        const remapped = formula.replace(/(\$?)(33|49|65|80|96)(?=:|$)/g, (match, absolute: string, row: string) =>
          `${absolute}${sourceRows.get(Number(row)) ?? row}`);
        return `<c:f>${remapped}</c:f>`;
      });
      return withCurrentPeriod.replace(/<c:numRef>[\s\S]*?<\/c:numRef>/g, referenceXml => {
        const formula = referenceXml.match(/<c:f>([\s\S]*?)<\/c:f>/)?.[1];
        const reference = formula?.match(/(?:'([^']+)'|([^!]+))!\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?/);
        if (!formula || !reference) return referenceXml;
        const sheetName = reference[1] ?? reference[2];
        const sheetPath = sheetPaths.get(sheetName);
        const values = sheetPath ? changes.get(sheetPath) : undefined;
        if (!values) return referenceXml;
        const firstColumn = reference[3].split("").reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0);
        const firstRow = Number(reference[4]);
        const lastColumn = reference[5]
          ? reference[5].split("").reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0)
          : firstColumn;
        const lastRow = Number(reference[6] ?? reference[4]);
        const points: number[] = [];
        for (let row = firstRow; row <= lastRow; row++) {
          for (let column = firstColumn; column <= lastColumn; column++) {
            const value = values.get(`${excelColumnName(column)}${row}`);
            if (typeof value !== "number") return referenceXml;
            points.push(value);
          }
        }
        return referenceXml.replace(/<c:pt\b([^>]*\bidx="(\d+)"[^>]*)>([\s\S]*?)<\/c:pt>/g, (point, attributes, index, body) => {
          const value = points[Number(index)];
          if (value === undefined) return point;
          return `<c:pt${attributes}>${body.replace(/<c:v>[\s\S]*?<\/c:v>/, `<c:v>${value}</c:v>`)}</c:pt>`;
        });
      });
    });
    zip.file(path, updated);
  }
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

async function exportToExcel(
  records: DailyMovementRecord[],
  carrierFilter: string,
  summaryRecords: DailyMovementRecord[] = records,
): Promise<void> {
  const sourceRecords = carrierFilter === "ALL"
    ? summaryRecords
    : summaryRecords.filter(record => record.carrier === carrierFilter);
  const periodRecords = carrierFilter === "ALL"
    ? records
    : records.filter(record => record.carrier === carrierFilter);
  const period = periodRecords[0]?.date.slice(0, 7) ?? sourceRecords[0]?.date.slice(0, 7) ?? "";
  if (!period) throw new Error("Tidak ada data untuk diekspor.");
  const knownCarriers = new Set(TEMPLATE_CARRIERS);
  const unknownCarriers = [...new Set(sourceRecords.map(record => record.carrier))]
    .filter(carrier => !knownCarriers.has(carrier));
  if (unknownCarriers.length) {
    throw new Error(`Carrier tidak tersedia dalam template: ${unknownCarriers.join(", ")}`);
  }

  const response = await fetch("/templates/smrt-daily-movement-template.xlsx");
  if (!response.ok) throw new Error("Template Excel tidak dapat dimuat.");
  const zip = await JSZip.loadAsync(await response.arrayBuffer());
  const sheetPaths = await getWorksheetPaths(zip);
  const changes = new Map<string, Map<string, string | number>>();
  const put = (sheetName: string, address: string, value: string | number) => {
    const path = sheetPaths.get(sheetName);
    if (!path) throw new Error(`Sheet "${sheetName}" tidak ditemukan di template.`);
    let sheetChanges = changes.get(path);
    if (!sheetChanges) {
      sheetChanges = new Map();
      changes.set(path, sheetChanges);
    }
    sheetChanges.set(address, value);
  };

  const monthRecords = new Map<string, DailyMovementRecord[]>();
  for (const record of sourceRecords) {
    const month = record.date.slice(0, 7);
    const group = monthRecords.get(month) ?? [];
    group.push(record);
    monthRecords.set(month, group);
  }
  const summaryCarriers = [
    "SITC", "CMA", "HGL", "INFINITY", "ASL", "WINFAST", "SLA", "UFC", "SITC COWIN",
    "MAP", "BSL", "QINGDAO", "YASUDA", "SQIL", "JCCL", "MTSN", "VSB", "HGCL", "WHL",
    "FCL", "SNG", "ICON", "VAST", "LX PANTOS", "SAFETRANS", "MUSKAN", "MAXON", "MWN",
    "CARU", "FDL", "OZTL", "TSLINE", "HMKL", "LKA", "KCA-OVP", "SEALEAD", "MOHILL",
    "CAI", "TIL", "TGL", "NOBEL", "KCA", "DHC", "CULINES", "SGMW", "EW", "APL", "TCLC",
  ];
  const carrierAliases: Record<string, string> = {
    INFINITY: "INF", QINGDAO: "QINGDAO HLT", "LX PANTOS": "LX",
    HMKL: "HKML", MOHILL: "MHL",
  };
  const detailsCarriers = [
    "SITC", "CMA", "HGL", "WINFAST", "UFC", "INF", "YASUDA", "ASL", "SITC COWIN",
    "BSL", "MAP", "QINGDAO HLT", "SQIL", "SLA", "JCCL", "MTSN", "VSB", "HGCL",
    "WHL", "FCL", "SNG", "ICON", "VAST", "LX", "SAFETRANS", "MUSKAN", "MAXON",
    "CARU", "FDL", "OZTL", "TSLINE", "HKML", "LKA", "KCA-OVP", "CAI", "SEALEAD",
    "TIL", "MHL", "TGL", "MWN", "KCA", "DHC", "CULINES", "APL", "NOBEL", "SGMW", "EW", "TCLC",
  ];
  const summaryBlocks = [
    { header: 20, firstData: 23, width: 6, inFields: ["inImport"], outFields: ["outExport"] },
    { header: 36, firstData: 39, width: 6, inFields: ["inOB"], outFields: ["outRepo"] },
    { header: 52, firstData: 55, width: 6, inFields: ["inOnHire"], outFields: ["outOffHire"] },
    { header: 67, firstData: 70, width: 3, inFields: [], outFields: ["outFreeUse"] },
    { header: 83, firstData: 86, width: 6, inFields: ["inImport", "inOB", "inOnHire"], outFields: ["outExport", "outRepo", "outFreeUse", "outOffHire"] },
  ] as const;
  const summarySheet = "Summary-movement";
  const detailsSheet = "SUMMARY-Details";
  const keys = ["20", "40GP", "40HC", "40HR", "45"] as const;
  const summaryValues = (counts: ContainerCounts): [number, number, number] => [
    counts["20"],
    counts["40GP"] + counts["40HC"] + counts["40HR"],
    counts["45"],
  ];
  const sumFields = (
    source: DailyMovementRecord[],
    carrier: string | undefined,
    fields: readonly (keyof Pick<DailyMovementRecord, "inImport" | "inOB" | "inOnHire" | "outExport" | "outRepo" | "outFreeUse" | "outOffHire">)[],
  ): ContainerCounts => {
    const total = { ...ZERO_COUNTS };
    for (const record of source) {
      if (carrier && record.carrier !== carrier) continue;
      for (const field of fields) {
        for (const key of keys) total[key] += record[field][key];
      }
    }
    return total;
  };
  const sumCountFields = (
    source: DailyMovementRecord[],
    carrier: string | undefined,
    fields: readonly (keyof Pick<DailyMovementRecord, "inImport" | "inOB" | "inOnHire" | "outExport" | "outRepo" | "outFreeUse" | "outOffHire">)[],
  ) => sumFields(source, carrier, fields);
  const daysInMonth = (year: number, month: number) => new Date(year, month, 0).getDate();
  const excelSerial = (year: number, month: number, day: number) =>
    Math.floor(Date.UTC(year, month - 1, day) / 86400000) + 25569;
  const months = [
    "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE",
    "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER",
  ];
  const [yearText, monthText] = period.split("-");
  const year = Number(yearText);
  const month = Number(monthText);
  const chartMonth = month;
  const today = new Date();
  const movementFields = [
    "inImport", "inOB", "inOnHire", "outExport", "outRepo", "outFreeUse", "outOffHire",
  ] as const;

  for (let summaryMonth = 1; summaryMonth <= 12; summaryMonth++) {
    const ym = `${year}-${String(summaryMonth).padStart(2, "0")}`;
    const monthlyRecords = monthRecords.get(ym) ?? [];
    const latestMovementDate = monthlyRecords.reduce(
      (latest, record) => movementFields.some(field => keys.some(key => record[field][key] !== 0))
        && record.date > latest ? record.date : latest,
      "",
    );
    const isCurrentMonth = year === today.getFullYear() && summaryMonth === today.getMonth() + 1;
    const dataDay = isCurrentMonth && latestMovementDate
      ? Number(latestMovementDate.slice(-2))
      : daysInMonth(year, summaryMonth);
    const dataDate = excelSerial(year, summaryMonth, dataDay);
    for (const block of summaryBlocks) {
      const row = block.firstData + summaryMonth - 1;
      put(summarySheet, `B${row}`, year);
      put(summarySheet, `C${row}`, dataDate);
      put(summarySheet, `KE${row}`, year);
      put(summarySheet, `KF${row}`, dataDate);

      for (let index = 0; index < summaryCarriers.length; index++) {
        const carrier = carrierAliases[summaryCarriers[index]] ?? summaryCarriers[index];
        const inCounts = sumCountFields(monthlyRecords, carrier, block.inFields);
        const outCounts = sumCountFields(monthlyRecords, carrier, block.outFields);
        const inValues = summaryValues(inCounts);
        const outValues = summaryValues(outCounts);
        const startColumn = 4 + index * block.width;
        for (let valueIndex = 0; valueIndex < inValues.length; valueIndex++) {
          if (block.width === 3) {
            put(summarySheet, `${excelColumnName(startColumn + valueIndex)}${row}`, outValues[valueIndex]);
          } else {
            put(summarySheet, `${excelColumnName(startColumn + valueIndex)}${row}`, inValues[valueIndex]);
            put(summarySheet, `${excelColumnName(startColumn + valueIndex + 3)}${row}`, outValues[valueIndex]);
          }
        }
      }

      const totalIn = sumCountFields(monthlyRecords, undefined, block.inFields);
      const totalOut = sumCountFields(monthlyRecords, undefined, block.outFields);
      const totalValues = summaryValues(block.width === 3 ? totalOut : totalIn);
      const totalColumn = 4 + summaryCarriers.length * block.width;
      for (let valueIndex = 0; valueIndex < totalValues.length; valueIndex++) {
        put(summarySheet, `${excelColumnName(totalColumn + valueIndex)}${row}`, totalValues[valueIndex]);
      }
      if (block.width === 6) {
        const totalTeu = calcTEU(totalIn);
        put(summarySheet, `${excelColumnName(totalColumn + 3)}${row}`, totalTeu);
      }
    }

    for (let index = 0; index < 19; index++) {
      const carrier = carrierAliases[summaryCarriers[index]] ?? summaryCarriers[index];
      const totalIn = sumCountFields(monthlyRecords, carrier, ["inImport", "inOB", "inOnHire"]);
      const totalOut = sumCountFields(monthlyRecords, carrier, ["outExport", "outRepo", "outFreeUse", "outOffHire"]);
      const column = excelColumnName(293 + index);
      put(summarySheet, `${column}${23 + summaryMonth - 1}`, calcTotalBox(totalIn) + calcTotalBox(totalOut));
    }
  }

  const totalStock = { ...ZERO_COUNTS };
  for (const carrier of detailsCarriers) {
    const latest = periodRecords
      .filter(record => record.carrier === carrier)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (latest) {
      for (const key of keys) totalStock[key] += latest.stock[key];
    }
  }
  const detailTotals = createMovementNumbers(periodRecords, undefined, totalStock);
  for (let index = 0; index < detailsCarriers.length; index++) {
    const carrier = detailsCarriers[index];
    const carrierRecords = periodRecords.filter(record => record.carrier === carrier);
    const lastRecord = [...carrierRecords].sort((a, b) => b.date.localeCompare(a.date))[0];
    const stock = lastRecord?.stock ?? { ...ZERO_COUNTS };
    const values = createMovementNumbers(carrierRecords, carrier, stock);
    for (let valueIndex = 0; valueIndex < values.length; valueIndex++) {
      put(detailsSheet, `${excelColumnName(valueIndex + 2)}${index + 8}`, values[valueIndex]);
    }
  }
  for (let index = 0; index < detailTotals.length; index++) {
    put(detailsSheet, `${excelColumnName(index + 2)}55`, detailTotals[index]);
  }

  for (const carrier of TEMPLATE_CARRIERS) {
    const sheetPath = sheetPaths.get(carrier);
    if (!sheetPath) throw new Error(`Sheet "${carrier}" tidak ditemukan di template.`);
    const sheetXml = await zip.file(sheetPath)!.async("string");
    const dateRows = findDateRows(sheetXml);
    if (dateRows.length === 0) throw new Error(`Tanggal tidak ditemukan pada sheet "${carrier}".`);
    const carrierRecords = periodRecords.filter(record => record.carrier === carrier);
    const previousRecord = sourceRecords
      .filter(record => record.carrier === carrier && record.date < `${period}-01`)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    const opening = previousRecord?.stock
      ?? carrierRecords.find(record => hasContainerCounts(record.openingStock))?.openingStock
      ?? carrierRecords[0]?.openingStock
      ?? sourceRecords.find(record => record.carrier === carrier)?.openingStock
      ?? { ...ZERO_COUNTS };
    const calendar = buildCalendarRecords(carrierRecords, carrier, period, opening);
    const calendarByDay = new Map(calendar.map(record => [Number(record.date.slice(-2)), record]));
    const latest = calendar[calendar.length - 1];
    for (let index = 0; index < dateRows.length; index++) {
      const row = dateRows[index];
      const day = index + 1;
      const dayDate = day <= daysInMonth(year, month)
        ? excelSerial(year, month, day)
        : excelSerial(year, month + 1, 1);
      put(carrier, `A${row}`, dayDate);
      const dayRecord = calendarByDay.get(day);
      const values = createMovementNumbers(
        dayRecord ? [dayRecord] : [],
        carrier,
        dayRecord?.stock ?? latest?.stock ?? opening,
      );
      for (let valueIndex = 0; valueIndex < values.length; valueIndex++) {
        put(carrier, `${excelColumnName(valueIndex + 2)}${row}`, values[valueIndex]);
      }
    }
    const totalRow = Math.max(...dateRows) + 1;
    const carrierTotals = createMovementNumbers(carrierRecords, carrier, latest?.stock ?? opening);
    put(carrier, `A${totalRow}`, ` TOTAL MOVEMENT ${months[month - 1]}`);
    put(carrier, "AW4", `STOCK ${months[(month + 10) % 12]}`);
    for (let valueIndex = 0; valueIndex < carrierTotals.length; valueIndex++) {
      put(carrier, `${excelColumnName(valueIndex + 2)}${totalRow}`, carrierTotals[valueIndex]);
    }
    for (let index = 0; index < keys.length; index++) {
      put(carrier, `${excelColumnName(index + 49)}6`, opening[keys[index]]);
    }
  }

  const detailTitle = `DAILY SUMMARY MOVEMENT ON ${months[month - 1]} ${year}`;
  put(detailsSheet, "A3", detailTitle);
  put(detailsSheet, "A55", ` TOTAL MOVEMENT ${months[month - 1]}`);
  for (const carrier of TEMPLATE_CARRIERS) put(carrier, "A3", `${carrier} PERIODE ${months[month - 1]} ${year}`);

  for (const [path, sheetChanges] of changes) {
    const file = zip.file(path);
    if (!file) throw new Error(`Worksheet template tidak ditemukan: ${path}`);
    zip.file(path, patchWorksheetXml(await file.async("string"), sheetChanges));
  }
  await updateChartCaches(zip, sheetPaths, changes, chartMonth);

  const out = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  const exportDate = periodRecords.reduce(
    (latest, record) => record.date > latest ? record.date : latest,
    period,
  );
  const filename = carrierFilter === "ALL"
    ? `SMRT_Daily_Movement_All_${exportDate}.xlsx`
    : `SMRT_Daily_Movement_${carrierFilter.replace(/\s/g, "_")}_${exportDate}.xlsx`;
  triggerBlobDownload(out, filename);
}

// Template carriers sesuai sheet asli
const TEMPLATE_CARRIERS = [
  "SITC", "CMA", "HGL", "INF", "YASUDA", "ASL", "SLA",
  "SITC COWIN", "WINFAST", "UFC", "QINGDAO HLT",
  "BSL", "MAP", "SQIL", "JCCL", "MTSN", "VSB", "HGCL",
  "WHL", "FCL", "SNG", "ICON", "VAST", "LX", "MUSKAN",
  "SAFETRANS", "MAXON", "MWN", "CARU", "FDL", "OZTL",
  "TSLINE", "HKML", "LKA", "SEALEAD", "TCLC", "MHL",
  "TIL", "CAI", "TGL", "APL", "KCA-OVP", "KCA", "DHC", "SLG",
  "CULINES", "NOBEL", "SGMW", "EW",
];

const SUMMARY_PREVIEW_GROUPS: {
  label: string;
  inFields: readonly MovementField[];
  outFields: readonly MovementField[];
}[] = [
  { label: "LOLO", inFields: ["inImport"], outFields: ["outExport"] },
  { label: "REPO", inFields: ["inOB"], outFields: ["outRepo"] },
  { label: "ONHIRE / OFFHIRE", inFields: ["inOnHire"], outFields: ["outOffHire"] },
  { label: "FREE USE", inFields: [], outFields: ["outFreeUse"] },
  {
    label: "TOTAL IN / OUT",
    inFields: ["inImport", "inOB", "inOnHire"],
    outFields: ["outExport", "outRepo", "outFreeUse", "outOffHire"],
  },
];

const SUMMARY_PREVIEW_CARRIERS = [
  { label: "SITC", carrier: "SITC" }, { label: "CMA", carrier: "CMA" },
  { label: "HGL", carrier: "HGL" }, { label: "INFINITY", carrier: "INF" },
  { label: "ASL", carrier: "ASL" }, { label: "WINFAST", carrier: "WINFAST" },
  { label: "SLA", carrier: "SLA" }, { label: "UFC", carrier: "UFC" },
  { label: "SITC COWIN", carrier: "SITC COWIN" }, { label: "MAP", carrier: "MAP" },
  { label: "BSL", carrier: "BSL" }, { label: "QINGDAO", carrier: "QINGDAO HLT" },
  { label: "YASUDA", carrier: "YASUDA" }, { label: "SQIL", carrier: "SQIL" },
  { label: "JCCL", carrier: "JCCL" }, { label: "MTSN", carrier: "MTSN" },
  { label: "VSB", carrier: "VSB" }, { label: "HGCL", carrier: "HGCL" },
  { label: "WHL", carrier: "WHL" }, { label: "FCL", carrier: "FCL" },
  { label: "SNG", carrier: "SNG" }, { label: "ICON", carrier: "ICON" },
  { label: "VAST", carrier: "VAST" }, { label: "LX PANTOS", carrier: "LX" },
  { label: "SAFETRANS", carrier: "SAFETRANS" }, { label: "MUSKAN", carrier: "MUSKAN" },
  { label: "MAXON", carrier: "MAXON" }, { label: "MWN", carrier: "MWN" },
  { label: "CARU", carrier: "CARU" }, { label: "FDL", carrier: "FDL" },
  { label: "OZTL", carrier: "OZTL" }, { label: "TSLINE", carrier: "TSLINE" },
  { label: "HMKL", carrier: "HKML" }, { label: "LKA", carrier: "LKA" },
  { label: "KCA-OVP", carrier: "KCA-OVP" }, { label: "SEALEAD", carrier: "SEALEAD" },
  { label: "MOHILL", carrier: "MHL" }, { label: "CAI", carrier: "CAI" },
  { label: "TIL", carrier: "TIL" }, { label: "TGL", carrier: "TGL" },
  { label: "NOBEL", carrier: "NOBEL" }, { label: "KCA", carrier: "KCA" }, { label: "DHC", carrier: "DHC" }, { label: "SLG", carrier: "SLG" },
  { label: "CULINES", carrier: "CULINES" }, { label: "SGMW", carrier: "SGMW" },
  { label: "EW", carrier: "EW" }, { label: "APL", carrier: "APL" },
  { label: "TCLC", carrier: "TCLC" },
];

const DETAILS_PREVIEW_GROUPS = [
  { label: "IMPORT", start: 0, columns: ["20", "40GP", "40HC", "40HR", "45"] },
  { label: "REPO IN (OB)", start: 5, columns: ["20", "40GP", "40HC", "40HR", "45"] },
  { label: "ONHIRE", start: 10, columns: ["20", "40GP", "40HC", "40HR", "45"] },
  { label: "TOTAL IN", start: 15, columns: ["TEU", "BOX"] },
  { label: "EXPORT", start: 17, columns: ["20", "40GP", "40HC", "40HR", "45"] },
  { label: "REPO OUT", start: 22, columns: ["20", "40GP", "40HC", "40HR", "45"] },
  { label: "FREE USE", start: 27, columns: ["20", "40GP", "40HC", "40HR", "45"] },
  { label: "OFFHIRE", start: 32, columns: ["20", "40GP", "40HC", "40HR", "45"] },
  { label: "TOTAL OUT", start: 37, columns: ["TEU", "BOX", "IN-OUT"] },
  { label: "STOCK", start: 40, columns: ["20", "40GP", "40HC", "40HR", "45", "TEU", "BOX"] },
];

function compactSummaryCounts(counts: ContainerCounts): number[] {
  return [counts["20"], counts["40GP"] + counts["40HC"] + counts["40HR"], counts["45"]];
}

function buildSummaryMovementPreview(records: DailyMovementRecord[], carrierFilter: string) {
  const scopedRecords = carrierFilter === "ALL"
    ? records
    : records.filter(record => record.carrier === carrierFilter);
  const carriers = carrierFilter === "ALL"
    ? SUMMARY_PREVIEW_CARRIERS
    : SUMMARY_PREVIEW_CARRIERS.filter(item => item.carrier === carrierFilter);
  const visibleCarriers = carriers.length ? carriers : [{ label: carrierFilter, carrier: carrierFilter }];
  const sumFields = (source: DailyMovementRecord[], fields: readonly MovementField[]) => {
    const total = { ...ZERO_COUNTS };
    for (const record of source) {
      for (const field of fields) {
        for (const type of CONTAINER_TYPES) total[type] += record[field][type];
      }
    }
    return total;
  };
  const buildRow = (carrier: string, source: DailyMovementRecord[], displayName = carrier) => ({
    carrier,
    displayName,
    groups: SUMMARY_PREVIEW_GROUPS.map(group => ({
      incoming: compactSummaryCounts(sumFields(source, group.inFields)),
      outgoing: compactSummaryCounts(sumFields(source, group.outFields)),
    })),
  });
  return [
    ...visibleCarriers.map(({ carrier, label }) => buildRow(
      carrier,
      scopedRecords.filter(record => record.carrier === carrier),
      label,
    )),
    buildRow("TOTAL", scopedRecords),
  ];
}

function buildSummaryDetailsPreview(records: DailyMovementRecord[], carrierFilter: string) {
  const scopedRecords = carrierFilter === "ALL"
    ? records
    : records.filter(record => record.carrier === carrierFilter);
  const carriers = carrierFilter === "ALL" ? TEMPLATE_CARRIERS : [carrierFilter];
  const rows = carriers.map(carrier => {
    const carrierRecords = scopedRecords.filter(record => record.carrier === carrier);
    const latest = [...carrierRecords].sort((a, b) => b.date.localeCompare(a.date))[0];
    return {
      carrier,
      values: createMovementNumbers(carrierRecords, carrier, latest?.stock ?? { ...ZERO_COUNTS }),
      isTotal: false,
    };
  });
  const totalStock = { ...ZERO_COUNTS };
  for (const carrier of carriers) {
    const latest = scopedRecords
      .filter(record => record.carrier === carrier)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (latest) for (const type of CONTAINER_TYPES) totalStock[type] += latest.stock[type];
  }
  return [
    ...rows,
    { carrier: "TOTAL MOVEMENT", values: createMovementNumbers(scopedRecords, undefined, totalStock), isTotal: true },
  ];
}

async function downloadTemplate(): Promise<void> {
  const response = await fetch("/templates/smrt-daily-movement-template.xlsx");
  if (!response.ok) throw new Error("Template Excel tidak dapat dimuat.");
  triggerBlobDownload(await response.blob(), "SMRT_Daily_Movement_Template.xlsx");
}

// ══════════════════════════════════════════════════════════════
// EXCEL PARSE
// ══════════════════════════════════════════════════════════════

/** Parse a per-carrier sheet (like "SITC") from the template Excel */
function parseCarrierSheet(sheet: XLSX.WorkSheet, carrierName: string): DailyMovementRecord[] {
  const json: Record<string, unknown>[] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  const records: DailyMovementRecord[] = [];
  const openingValues = Object.values(json[5] ?? {}).slice(48, 53).map(value => Number(value));
  const opening: ContainerCounts = {
    "20": Number.isFinite(openingValues[0]) ? openingValues[0] : 0,
    "40GP": Number.isFinite(openingValues[1]) ? openingValues[1] : 0,
    "40HC": Number.isFinite(openingValues[2]) ? openingValues[2] : 0,
    "40HR": Number.isFinite(openingValues[3]) ? openingValues[3] : 0,
    "45": Number.isFinite(openingValues[4]) ? openingValues[4] : 0,
  };

  // Data starts at row 7 (index 7) in per-carrier sheets
  for (let i = 7; i < json.length; i++) {
    const vals = Object.values(json[i]) as (string | number)[];
    if (!vals[0] || typeof vals[0] !== "number") continue;

    // Convert Excel date serial to ISO date
    let dateStr = "";
    if (typeof vals[0] === "number") {
      const d = XLSX.SSF.parse_date_code(vals[0]);
      if (d) {
        dateStr = `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
      }
    }
    if (!dateStr) continue;

    const rec: DailyMovementRecord = {
      id: `${carrierName}-${dateStr}`,
      date: dateStr,
      carrier: carrierName,
      // IN movements (indices 1-5, 6-10, 11-15)
      inImport: makeCounts(
        Number(vals[1]) || 0, Number(vals[2]) || 0, Number(vals[3]) || 0,
        Number(vals[4]) || 0, Number(vals[5]) || 0,
      ),
      inOB: makeCounts(
        Number(vals[6]) || 0, Number(vals[7]) || 0, Number(vals[8]) || 0,
        Number(vals[9]) || 0, Number(vals[10]) || 0,
      ),
      inOnHire: makeCounts(
        Number(vals[11]) || 0, Number(vals[12]) || 0, Number(vals[13]) || 0,
        Number(vals[14]) || 0, Number(vals[15]) || 0,
      ),
      // OUT movements (indices 18-22, 23-27, 28-32, 33-37)
      outExport: makeCounts(
        Number(vals[18]) || 0, Number(vals[19]) || 0, Number(vals[20]) || 0,
        Number(vals[21]) || 0, Number(vals[22]) || 0,
      ),
      outRepo: makeCounts(
        Number(vals[23]) || 0, Number(vals[24]) || 0, Number(vals[25]) || 0,
        Number(vals[26]) || 0, Number(vals[27]) || 0,
      ),
      outFreeUse: makeCounts(
        Number(vals[28]) || 0, Number(vals[29]) || 0, Number(vals[30]) || 0,
        Number(vals[31]) || 0, Number(vals[32]) || 0,
      ),
      outOffHire: makeCounts(
        Number(vals[33]) || 0, Number(vals[34]) || 0, Number(vals[35]) || 0,
        Number(vals[36]) || 0, Number(vals[37]) || 0,
      ),
      stock: { ...ZERO_COUNTS },
      openingStock: { ...opening },
    };

    records.push(rec);
  }

  return records;
}

// ══════════════════════════════════════════════════════════════
// HTR RAW DATA PARSE
// ══════════════════════════════════════════════════════════════

// Map HTR Customer Code → Template Carrier Name
const HTR_CARRIER_MAP: Record<string, string> = {
  "SIT": "SITC",
  "CMA CGM": "CMA",
  "ASL": "ASL",
  "SNG": "SNG",
  "SLL": "SAFETRANS",
  "LXPI": "LX",
  "LKA": "LKA",
  "TCLC": "TCLC",
  "HGL": "HGL",
  "INF": "INF",
  "WINFAST": "WINFAST",
  "SLA": "SLA",
  "UFC": "UFC",
  "SITC COWIN": "SITC COWIN",
  "MAP": "MAP",
  "BSL": "BSL",
  "QINGDAO": "QINGDAO HLT",
  "YASUDA": "YASUDA",
  "SQIL": "SQIL",
  "JCCL": "JCCL",
  "MTSN": "MTSN",
  "VSB": "VSB",
  "HGCL": "HGCL",
  "WHL": "WHL",
  "FCL": "FCL",
  "ICON": "ICON",
  "VAST": "VAST",
  "LX": "LX",
  "SAFETRANS": "SAFETRANS",
  "MUSKAN": "MUSKAN",
  "MAXON": "MAXON",
  "CARU": "CARU",
  "FDL": "FDL",
  "OZTL": "OZTL",
  "TSLINE": "TSLINE",
  "HKML": "HKML",
  "SEALEAD": "SEALEAD",
  "MOHILL": "MHL",
  "CAI": "CAI",
  "TIL": "TIL",
  "TGL": "TGL",
  "NOBEL": "NOBEL",
  "MWN": "MWN",
  "KCA": "KCA",
  "CULINES": "CULINES",
  "SGMW": "SGMW",
  "EW": "EW",
  "APL": "APL",
};

// Map HTR Size & Type → Template Container Type key
const HTR_SIZE_MAP: Record<string, "20" | "40GP" | "40HC" | "40HR" | "45"> = {
  "20GP": "20",
  "20RF": "20",    // 20' Reefer counts as 20' box
  "20OT": "20",    // 20' Open Top counts as 20' box
  "20FR": "20",
  "40GP": "40GP",
  "40HC": "40HC",
  "40HR": "40HR",
  "40FR": "40HR",  // 40' Flat Rack → HR/FR/OT
  "40FH": "40HR",  // 40' Flat Rack → HR/FR/OT
  "40OT": "40HR",  // 40' Open Top → HR/FR/OT
  "45HC": "45",
  "45GP": "45",
};

// Map HTR ActIn → Movement type
// IN movements: IMPORT, OB, ONHIRE
// OUT movements: EXPORT, REPO, FREEUSE, OFFHIRE
type MovementTarget =
  | { dir: "in"; field: "inImport" | "inOB" | "inOnHire" }
  | { dir: "out"; field: "outExport" | "outRepo" | "outFreeUse" | "outOffHire" };

const HTR_ACTIN_MAP: Record<string, MovementTarget> = {
  "IM": { dir: "in", field: "inImport" },
  "OB": { dir: "in", field: "inOB" },
  "ON": { dir: "in", field: "inOnHire" },
  "ONHIRE": { dir: "in", field: "inOnHire" },
  "EX": { dir: "out", field: "outExport" },
  "EXP": { dir: "out", field: "outExport" },
  "EXPORT": { dir: "out", field: "outExport" },
  "REPO": { dir: "out", field: "outRepo" },
  "RE": { dir: "out", field: "outRepo" },
  "RPO": { dir: "out", field: "outRepo" },
  "FU": { dir: "out", field: "outFreeUse" },
  "FREEUSE": { dir: "out", field: "outFreeUse" },
  "FREE": { dir: "out", field: "outFreeUse" },
  "FRE": { dir: "out", field: "outFreeUse" },
  "OFF": { dir: "out", field: "outOffHire" },
  "OFFHIRE": { dir: "out", field: "outOffHire" },
};

type MovementDirection = "in" | "out";
type ParsedMovementRecord = {
  record: DailyMovementRecord;
  directions: Set<MovementDirection>;
};

function parseHTRDate(value: unknown): string | null {
  if (typeof value === "number") {
    const date = XLSX.SSF.parse_date_code(value);
    if (date && date.y > 0 && date.m > 0 && date.d > 0) {
      return `${date.y}-${String(date.m).padStart(2, "0")}-${String(date.d).padStart(2, "0")}`;
    }
  }
  if (typeof value === "string") {
    const match = value.trim().match(/^(\d{4})[-/]?(\d{2})[-/]?(\d{2})(?:\D|$)/);
    if (match) {
      const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
      const date = new Date(Date.UTC(year, month - 1, day));
      if (date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day) {
        return `${match[1]}-${match[2]}-${match[3]}`;
      }
    }
  }
  return null;
}

function parseHTRFile(sheet: XLSX.WorkSheet): ParsedMovementRecord[] {
  const rows: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  if (rows.length < 2) return [];

  const headers = rows[0].map(value => String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, ""));
  const customerColumn = headers.indexOf("customercode");
  const sizeColumn = headers.indexOf("sizetype");
  const directionColumns = (["in", "out"] as const).flatMap(dir => {
    const activityColumn = headers.indexOf(`act${dir}`);
    const dateColumn = headers.indexOf(`dtm${dir}`);
    if (activityColumn < 0) return [];
    if (dateColumn < 0) throw new Error(`Kolom Dtm ${dir.toUpperCase()} tidak ditemukan.`);
    return [{ dir, activityColumn, dateColumn }];
  });
  if (customerColumn < 0 || sizeColumn < 0 || directionColumns.length === 0) {
    throw new Error("Kolom Customer Code, Size & Type, atau Act In/Act Out tidak ditemukan.");
  }

  const aggregated = new Map<string, ParsedMovementRecord>();
  const issues = new Set<string>();
  for (let rowIndex = 1; rowIndex < rows.length; rowIndex++) {
    const row = rows[rowIndex];
    if (row.every(value => String(value ?? "").trim() === "")) continue;
    const customerCode = String(row[customerColumn] ?? "").trim().toUpperCase();
    const sizeType = String(row[sizeColumn] ?? "").trim().toUpperCase();
    const containerType = HTR_SIZE_MAP[sizeType];
    const carrier = HTR_CARRIER_MAP[customerCode] ?? customerCode;
    if (!customerCode || !CARRIERS.some(name => name === carrier)) {
      issues.add(`Customer Code ${customerCode || "(kosong)"}`);
      continue;
    }
    if (!containerType) {
      issues.add(`Size & Type ${sizeType || "(kosong)"}`);
      continue;
    }

    for (const { dir, activityColumn, dateColumn } of directionColumns) {
      const activity = String(row[activityColumn] ?? "").trim().toUpperCase();
      if (!activity) continue;
      const movement = HTR_ACTIN_MAP[activity];
      if (!movement || movement.dir !== dir) {
        issues.add(`Act ${dir.toUpperCase()} ${activity}`);
        continue;
      }
      const date = parseHTRDate(row[dateColumn]);
      if (!date) {
        issues.add(`Dtm ${dir.toUpperCase()} baris ${rowIndex + 1}`);
        continue;
      }
      const key = `${date}|${carrier}`;
      let parsed = aggregated.get(key);
      if (!parsed) {
        parsed = {
          record: {
            id: `${carrier}-${date}`, date, carrier,
            inImport: { ...ZERO_COUNTS }, inOB: { ...ZERO_COUNTS }, inOnHire: { ...ZERO_COUNTS },
            outExport: { ...ZERO_COUNTS }, outRepo: { ...ZERO_COUNTS },
            outFreeUse: { ...ZERO_COUNTS }, outOffHire: { ...ZERO_COUNTS },
            stock: { ...ZERO_COUNTS }, openingStock: { ...ZERO_COUNTS },
          },
          directions: new Set(),
        };
        aggregated.set(key, parsed);
      }
      parsed.directions.add(dir);
      parsed.record[movement.field][containerType]++;
    }
  }
  if (issues.size > 0) {
    throw new Error(`Data HTR tidak dapat diproses: ${[...issues].join(", ")}.`);
  }
  return [...aggregated.values()];
}

// ══════════════════════════════════════════════════════════════
// SUB-COMPONENTS
// ══════════════════════════════════════════════════════════════

function KPICard({ label, value, sub, trend, icon: Icon }: {
  label: string;
  value: string | number;
  sub?: string;
  trend?: "up" | "down" | "neutral";
  icon?: React.ComponentType<{ size?: number; className?: string }>;
}) {
  const trendColor = trend === "up" ? "text-green-500" : trend === "down" ? "text-red-500" : "text-gray-400";
  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm px-5 py-4">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs text-gray-400 mb-2 leading-tight">{label}</p>
          <p className="text-2xl font-bold text-[#1a3353] leading-tight mb-1">{value}</p>
          {sub && <p className={`text-xs font-medium flex items-center gap-1 ${trendColor}`}>{sub}</p>}
        </div>
        {Icon && (
          <div className="w-9 h-9 rounded-xl bg-[#f0f4f8] flex items-center justify-center flex-shrink-0">
            <Icon size={18} className="text-[#1a3353]" />
          </div>
        )}
      </div>
    </div>
  );
}

/** Render a movement cell group (5 container types) */
function CountCells({ counts, colorClass }: { counts: ContainerCounts; colorClass: string }) {
  return (
    <>
      {CONTAINER_TYPES.map(ct => (
        <td key={ct} className={`px-1.5 py-2 text-center text-xs border-l border-gray-100 ${colorClass}`}>
          {counts[ct] || <span className="text-gray-200">0</span>}
        </td>
      ))}
    </>
  );
}

/** Main movement table with grouped headers */
function MovementTable({ rows }: { rows: TableRow[] }) {
  // Grand totals
  const grandTotals = useMemo(() => {
    if (rows.length === 0) return null;
    let totalIn = 0, totalOut = 0, totalInOut = 0;
    let teuIn = 0, teuOut = 0, teuStock = 0;
    let lastStock = { ...ZERO_COUNTS };
    for (const r of rows) {
      totalIn += r.totalBoxIn;
      totalOut += r.totalBoxOut;
      totalInOut += r.totalInOut;
      teuIn += r.teuIn;
      teuOut += r.teuOut;
      lastStock = r.stock;
    }
    teuStock = calcTEU(lastStock);
    return { totalIn, totalOut, totalInOut, teuIn, teuOut, teuStock, lastStock, totalBoxStock: calcTotalBox(lastStock) };
  }, [rows]);

  if (rows.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-12 text-center">
        <Package size={32} className="text-gray-300 mx-auto mb-3" />
        <p className="text-sm text-gray-400">No data available. Upload an Excel file to load movement data.</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="px-5 py-3.5 border-b border-gray-100">
        <p className="text-sm font-semibold text-[#1a3353]">Daily Movement Report — per Tanggal</p>
        <p className="text-xs text-gray-400 mt-0.5">IN: IMPORT / OB / ON HIRE · OUT: EXPORT / REPO / FREEUSE / OFFHIRE · Container: 20', 40'GP, 40'HC, 40'HR/FR/OT, 45'</p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          {/* ── Header Row 1: Sections ── */}
          <thead>
            <tr className="bg-[#1a3353] text-white">
              <th rowSpan={3} className="px-3 py-3 text-left font-semibold whitespace-nowrap sticky left-0 bg-[#1a3353] z-10" style={{ minWidth: 100 }}>
                DATED
              </th>
              <th colSpan={17} className="px-2 py-1.5 text-center font-semibold border-l border-white/10 bg-green-700/60">
                (IN)
              </th>
              <th colSpan={23} className="px-2 py-1.5 text-center font-semibold border-l border-white/10 bg-blue-700/60">
                (OUT)
              </th>
              <th colSpan={7} className="px-2 py-1.5 text-center font-semibold border-l border-white/10 bg-gray-600/60">
                (STOCK)
              </th>
            </tr>
            {/* ── Header Row 2: Movement Types ── */}
            <tr className="bg-[#2d5a8e] text-white text-[10px]">
              {/* IN: IMPORT */}
              <th colSpan={5} className="px-1 py-1.5 text-center font-medium border-l border-white/10">{IN_LABELS.IMPORT}</th>
              <th colSpan={5} className="px-1 py-1.5 text-center font-medium border-l border-white/10">{IN_LABELS.OB}</th>
              <th colSpan={5} className="px-1 py-1.5 text-center font-medium border-l border-white/10">{IN_LABELS.ONHIRE}</th>
              <th rowSpan={2} className="px-1 py-1 text-center font-medium border-l border-white/10 whitespace-nowrap">T.TEUS</th>
              <th rowSpan={2} className="px-1 py-1 text-center font-medium border-l border-white/10 whitespace-nowrap">TOTAL<br/>BOX (IN)</th>
              {/* OUT: EXPORT */}
              <th colSpan={5} className="px-1 py-1.5 text-center font-medium border-l border-white/10">{OUT_LABELS.EXPORT}</th>
              <th colSpan={5} className="px-1 py-1.5 text-center font-medium border-l border-white/10">{OUT_LABELS.REPO}</th>
              <th colSpan={5} className="px-1 py-1.5 text-center font-medium border-l border-white/10">{OUT_LABELS.FREEUSE}</th>
              <th colSpan={5} className="px-1 py-1.5 text-center font-medium border-l border-white/10">{OUT_LABELS.OFFHIRE}</th>
              <th rowSpan={2} className="px-1 py-1 text-center font-medium border-l border-white/10 whitespace-nowrap">T.TEUS</th>
              <th rowSpan={2} className="px-1 py-1 text-center font-medium border-l border-white/10 whitespace-nowrap">TOTAL<br/>BOX (OUT)</th>
              <th rowSpan={2} className="px-1 py-1 text-center font-medium border-l border-white/10 whitespace-nowrap">TOTAL<br/>BOX (IN-OUT)</th>
              {/* STOCK */}
              <th colSpan={5} className="px-1 py-1.5 text-center font-medium border-l border-white/10">STOCK</th>
              <th rowSpan={2} className="px-1 py-1 text-center font-medium border-l border-white/10 whitespace-nowrap">T.TEUS</th>
              <th rowSpan={2} className="px-1 py-1 text-center font-medium border-l border-white/10 whitespace-nowrap">TOTAL<br/>BOX</th>
            </tr>
            {/* ── Header Row 3: Container Types ── */}
            <tr className="bg-[#3a6ba0] text-white/80 text-[9px]">
              {IN_MOVEMENTS.map(() =>
                CONTAINER_TYPES.map(ct => (
                  <th key={ct} className="px-1 py-1 text-center font-normal border-l border-white/10 whitespace-nowrap">
                    {CONTAINER_LABELS[ct]}
                  </th>
                ))
              )}
              {OUT_MOVEMENTS.map(() =>
                CONTAINER_TYPES.map(ct => (
                  <th key={ct} className="px-1 py-1 text-center font-normal border-l border-white/10 whitespace-nowrap">
                    {CONTAINER_LABELS[ct]}
                  </th>
                ))
              )}
              {CONTAINER_TYPES.map(ct => (
                <th key={ct} className="px-1 py-1 text-center font-normal border-l border-white/10 whitespace-nowrap">
                  {CONTAINER_LABELS[ct]}
                </th>
              ))}
            </tr>
          </thead>

          {/* ── Body ── */}
          <tbody className="divide-y divide-gray-100">
            {rows.map((r, di) => (
              <tr
                key={r.date}
                className={`${di % 2 === 0 ? "bg-white" : "bg-gray-50/60"} hover:bg-[#f0f4f8] transition-colors`}
              >
                {/* DATED */}
                <td className="px-3 py-2.5 font-medium text-[#1a3353] whitespace-nowrap sticky left-0 bg-inherit z-10 border-r border-gray-200">
                  {formatDateShort(r.date)}
                </td>
                {/* IN: IMPORT */}
                <CountCells counts={r.inImport} colorClass="text-green-600 font-medium" />
                {/* IN: OB */}
                <CountCells counts={r.inOB} colorClass="text-green-500" />
                {/* IN: ON HIRE */}
                <CountCells counts={r.inOnHire} colorClass="text-green-400" />
                {/* IN totals */}
                <td className="px-1.5 py-2 text-center text-xs border-l border-gray-100 font-bold text-green-700">{r.teuIn || <span className="text-gray-200">0</span>}</td>
                <td className="px-1.5 py-2 text-center text-xs border-l border-gray-100 font-bold text-green-700 bg-green-50/50">{r.totalBoxIn || <span className="text-gray-200">0</span>}</td>
                {/* OUT: EXPORT */}
                <CountCells counts={r.outExport} colorClass="text-blue-600 font-medium" />
                {/* OUT: REPO */}
                <CountCells counts={r.outRepo} colorClass="text-blue-500" />
                {/* OUT: FREEUSE */}
                <CountCells counts={r.outFreeUse} colorClass="text-blue-400" />
                {/* OUT: OFFHIRE */}
                <CountCells counts={r.outOffHire} colorClass="text-blue-300" />
                {/* OUT totals */}
                <td className="px-1.5 py-2 text-center text-xs border-l border-gray-100 font-bold text-blue-700">{r.teuOut || <span className="text-gray-200">0</span>}</td>
                <td className="px-1.5 py-2 text-center text-xs border-l border-gray-100 font-bold text-blue-700 bg-blue-50/50">{r.totalBoxOut || <span className="text-gray-200">0</span>}</td>
                <td className="px-1.5 py-2 text-center text-xs border-l border-gray-100 font-bold text-[#1a3353]">{r.totalInOut || <span className="text-gray-200">0</span>}</td>
                {/* STOCK */}
                <CountCells counts={r.stock} colorClass="text-gray-700 font-medium" />
                <td className="px-1.5 py-2 text-center text-xs border-l border-gray-100 font-bold text-gray-700">{r.teuStock || <span className="text-gray-200">0</span>}</td>
                <td className="px-1.5 py-2 text-center text-xs border-l border-gray-100 font-bold text-gray-700 bg-gray-50/50">{r.totalBoxStock || <span className="text-gray-200">0</span>}</td>
              </tr>
            ))}
          </tbody>

          {/* ── Grand Total ── */}
          {grandTotals && (
            <tfoot>
              <tr className="bg-[#1a3353] text-white font-bold text-xs">
                <td className="px-3 py-3 sticky left-0 bg-[#1a3353] z-10 border-r border-white/20">GRAND TOTAL</td>
                {/* IN totals */}
                <td colSpan={15} className="text-center px-1.5 py-3 border-l border-white/20">—</td>
                <td className="px-1.5 py-3 text-center border-l border-white/20">{grandTotals.teuIn}</td>
                <td className="px-1.5 py-3 text-center border-l border-white/20">{grandTotals.totalIn}</td>
                {/* OUT totals */}
                <td colSpan={20} className="text-center px-1.5 py-3 border-l border-white/20">—</td>
                <td className="px-1.5 py-3 text-center border-l border-white/20">{grandTotals.teuOut}</td>
                <td className="px-1.5 py-3 text-center border-l border-white/20">{grandTotals.totalOut}</td>
                <td className="px-1.5 py-3 text-center border-l border-white/20">{grandTotals.totalInOut}</td>
                {/* STOCK */}
                {CONTAINER_TYPES.map(ct => (
                  <td key={ct} className="px-1.5 py-3 text-center border-l border-white/20">
                    {grandTotals.lastStock[ct]}
                  </td>
                ))}
                <td className="px-1.5 py-3 text-center border-l border-white/20">{grandTotals.teuStock}</td>
                <td className="px-1.5 py-3 text-center border-l border-white/20">{grandTotals.totalBoxStock}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ══════════════════════════════════════════════════════════════

export default function DailyMovementClient() {
  const [uploadedRecords, setUploadedRecords] = useState<DailyMovementRecord[]>([]);
  const [databaseReady, setDatabaseReady] = useState(false);
  const [databaseError, setDatabaseError] = useState<string | null>(null);
  const [loadingDatabase, setLoadingDatabase] = useState(true);
  const [savingUpload, setSavingUpload] = useState(false);
  // Month filter — format "2026-11"
  const [selectedMonth, setSelectedMonth] = useState<string>("");
  const [selectedCarrier, setSelectedCarrier] = useState<string>("ALL");
  const [previewSheet, setPreviewSheet] = useState<"movement" | "details">("movement");
  const [showUpload, setShowUpload] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [uploadedFileNames, setUploadedFileNames] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadDatabase = useCallback(async () => {
    const response = await fetch("/api/daily-movement", { cache: "no-store" });
    const body: { movements?: DailyMovementRecord[]; error?: string } = await response.json();
    if (response.status === 401) {
      sessionStorage.setItem("smrt_redirect_after_login", window.location.pathname);
      window.location.assign("/login");
      throw new Error("Sesi login sudah berakhir.");
    }
    if (!response.ok) throw new Error(body.error ?? "Gagal memuat data dari database.");
    if (!Array.isArray(body.movements)) throw new Error("Respons database tidak valid.");
    return body.movements.map(record => ({
      ...record,
      id: `${record.carrier}-${record.date}`,
      stock: { ...ZERO_COUNTS },
    }));
  }, []);

  const refreshDatabase = useCallback(async () => {
    setLoadingDatabase(true);
    try {
      const records = await loadDatabase();
      setUploadedRecords(records);
      setDatabaseError(null);
      setDatabaseReady(true);
    } catch (error) {
      setDatabaseReady(false);
      setDatabaseError(error instanceof Error ? error.message : "Gagal memuat database.");
    } finally {
      setLoadingDatabase(false);
    }
  }, [loadDatabase]);

  useEffect(() => {
    void refreshDatabase();
  }, [refreshDatabase]);

  useEffect(() => {
    const refreshSilently = () => {
      if (document.visibilityState !== "visible" || savingUpload) return;
      void loadDatabase()
        .then(records => {
          setUploadedRecords(records);
          setDatabaseReady(true);
          setDatabaseError(null);
        })
        .catch(error => {
          console.error("Failed to refresh daily movement data", error);
        });
    };
    const interval = window.setInterval(refreshSilently, 30_000);
    window.addEventListener("focus", refreshSilently);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshSilently);
    };
  }, [loadDatabase, savingUpload]);

  const allRecords = useMemo(
    () => calculateStockRecords(uploadedRecords),
    [uploadedRecords],
  );

  // Available months from all data
  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    for (const r of allRecords) {
      months.add(r.date.substring(0, 7)); // "2026-11"
    }
    return [...months].sort((a, b) => b.localeCompare(a));
  }, [allRecords]);

  // Auto-select latest month if not set
  useEffect(() => {
    if (!selectedMonth && availableMonths.length > 0) {
      setSelectedMonth(availableMonths[0]);
    }
  }, [availableMonths, selectedMonth]);

  // Filter records by selected month
  const monthRecords = useMemo(() => {
    if (!selectedMonth) return allRecords;
    return allRecords.filter(r => r.date.startsWith(selectedMonth));
  }, [allRecords, selectedMonth]);

  // Build table rows based on selection + month filter
  const rows = useMemo(() => {
    const allRows = buildTableRows(allRecords, selectedCarrier === "ALL" ? undefined : selectedCarrier);
    return selectedMonth ? allRows.filter(row => row.date.startsWith(selectedMonth)) : allRows;
  }, [allRecords, selectedCarrier, selectedMonth]);

  // Get dates and latest date info (within filtered month) — only dates with actual movement
  const dates = useMemo(() => {
    const movementFields: MovementField[] = ["inImport", "inOB", "inOnHire", "outExport", "outRepo", "outFreeUse", "outOffHire"];
    const activeDates = new Set(
      rows
        .filter(row => movementFields.some(f => CONTAINER_TYPES.some(t => row[f][t] !== 0)))
        .map(r => r.date),
    );
    return [...activeDates].sort((a, b) => b.localeCompare(a));
  }, [rows]);
  const latestDate = dates[0] ?? "";
  const latestRow = rows.find(r => r.date === latestDate);

  // Keep the carrier selector aligned with the fixed template tabs every month.
  const activeCarriers = useMemo(() => {
    return [...CARRIERS];
  }, []);

  const summaryMovementPreview = useMemo(
    () => buildSummaryMovementPreview(monthRecords, selectedCarrier),
    [monthRecords, selectedCarrier],
  );
  const summaryDetailsPreview = useMemo(
    () => buildSummaryDetailsPreview(monthRecords, selectedCarrier),
    [monthRecords, selectedCarrier],
  );
  const previewLatestMovementDate = useMemo(() => {
    const fields: MovementField[] = [
      "inImport", "inOB", "inOnHire", "outExport", "outRepo", "outFreeUse", "outOffHire",
    ];
    return monthRecords.reduce((latest, record) => {
      const hasMovement = fields.some(field => CONTAINER_TYPES.some(type => record[field][type] !== 0));
      return hasMovement && record.date > latest ? record.date : latest;
    }, "");
  }, [monthRecords]);
  const summaryMovementCarrierRows = summaryMovementPreview.filter(row => row.carrier !== "TOTAL");
  const summaryMovementTotal = summaryMovementPreview.find(row => row.carrier === "TOTAL");
  const summaryPeriodDate = useMemo(() => {
    if (!selectedMonth) return "";
    const [year, month] = selectedMonth.split("-").map(Number);
    const today = new Date();
    if (year === today.getFullYear() && month === today.getMonth() + 1 && previewLatestMovementDate) {
      return previewLatestMovementDate;
    }
    return `${selectedMonth}-${String(new Date(year, month, 0).getDate()).padStart(2, "0")}`;
  }, [selectedMonth, previewLatestMovementDate]);

  // KPI calculations
  const kpis = useMemo(() => {
    if (!latestRow) return { totalIn: 0, totalOut: 0, totalInOut: 0, totalStock: 0 };
    return {
      totalIn: latestRow.totalBoxIn,
      totalOut: latestRow.totalBoxOut,
      totalInOut: latestRow.totalInOut,
      totalStock: latestRow.totalBoxStock,
    };
  }, [latestRow]);

  // Handle file upload
  const handleFile = useCallback((file: File) => {
    if (!file.name.match(/\.(xlsx|xls)$/i)) {
      setUploadError("Format file tidak didukung. Gunakan .xlsx atau .xls.");
      return;
    }
    const reader = new FileReader();
    setSavingUpload(true);
    reader.onload = async (e) => {
      try {
        const data = new Uint8Array(e.target!.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: "array", cellDates: false });
        const parsedRecords: ParsedMovementRecord[] = [];

        // Check if this is HTR raw data (has a "Report" sheet with "Customer Code" header)
        const firstSheetName = wb.SheetNames[0];
        const firstSheet = wb.Sheets[firstSheetName];
        const firstRowData = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: "" })[0] as unknown[] ?? [];

        const isHTRRaw = firstRowData.some((cell: unknown) => {
          const h = String(cell ?? "").toLowerCase();
          return h.includes("customer code");
        });

        if (isHTRRaw) {
          // HTR raw data format — parse all sheets (usually just one "Report" sheet)
          for (const sheetName of wb.SheetNames) {
            const parsed = parseHTRFile(wb.Sheets[sheetName]);
            parsedRecords.push(...parsed);
          }
        } else {
          // Template format — parse per-carrier sheets
          for (const sheetName of wb.SheetNames) {
            if (!TEMPLATE_CARRIERS.includes(sheetName as (typeof TEMPLATE_CARRIERS)[number])) continue;
            const parsed = parseCarrierSheet(wb.Sheets[sheetName], sheetName);
            parsedRecords.push(...parsed.map(record => ({
              record,
              directions: new Set<MovementDirection>(["in", "out"]),
            })));
          }
        }

        if (parsedRecords.length === 0) {
          setUploadError("Tidak ada data yang dapat dibaca. Pastikan file sesuai format HTR atau template SMRT.");
          return;
        }

        const aggregated = new Map<string, ParsedMovementRecord>();
        for (const parsed of parsedRecords) {
          const { record, directions } = parsed;
          const key = `${record.date}|${record.carrier}`;
          const previous = aggregated.get(key);
          if (!previous || !isHTRRaw) {
            aggregated.set(key, parsed);
            continue;
          }
          for (const field of ["inImport", "inOB", "inOnHire", "outExport", "outRepo", "outFreeUse", "outOffHire"] as const) {
            previous.record[field] = addCounts(previous.record[field], record[field]);
          }
          for (const direction of directions) previous.directions.add(direction);
        }

        const payload = [...aggregated.values()].map(({ record, directions }) => ({
          date: record.date,
          carrier: record.carrier,
          directions: [...directions],
          openingStock: isHTRRaw ? null : record.openingStock,
          counts: {
            inImport: record.inImport, inOB: record.inOB, inOnHire: record.inOnHire,
            outExport: record.outExport, outRepo: record.outRepo,
            outFreeUse: record.outFreeUse, outOffHire: record.outOffHire,
          },
        }));
        const response = await fetch("/api/daily-movement", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const result: { error?: string } = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Gagal menyimpan data ke database.");

        try {
          setUploadedRecords(await loadDatabase());
          setDatabaseError(null);
        } catch (error) {
          setDatabaseReady(false);
          setDatabaseError(
            error instanceof Error
              ? `Data tersimpan, tetapi dashboard gagal diperbarui: ${error.message}`
              : "Data tersimpan, tetapi dashboard gagal diperbarui.",
          );
        }

        // Auto-switch to the month of the uploaded data
        const latestUploadedDate = [...aggregated.values()].reduce(
          (latest, { record }) => record.date > latest ? record.date : latest, "",
        );
        if (latestUploadedDate) {
          const uploadedMonth = latestUploadedDate.substring(0, 7);
          setSelectedMonth(uploadedMonth);
        }

        setUploadedFileNames(prev => [...prev, file.name]);
        setUploadError(null);
        setShowUpload(false);
      } catch (error) {
        setUploadError(error instanceof Error ? error.message : "Gagal membaca file. Pastikan file tidak rusak.");
      } finally {
        setSavingUpload(false);
      }
    };
    reader.onerror = () => {
      setUploadError("Gagal membaca file. Silakan coba lagi.");
      setSavingUpload(false);
    };
    reader.readAsArrayBuffer(file);
  }, [loadDatabase]);

  const handleClearUpload = () => {
    setUploadedFileNames([]);
    setUploadError(null);
  };

  const handleExport = () => {
    setExportError(null);
    void exportToExcel(monthRecords, selectedCarrier, allRecords).catch(error => {
      setExportError(error instanceof Error ? error.message : "Gagal mengekspor file Excel.");
    });
  };

  const carrierLabel = selectedCarrier === "ALL" ? "Summary (All Carriers)" : selectedCarrier;

  // Container type distribution
  const distribution = useMemo(() => {
    if (!latestRow) return [];
    const total = calcTotalBox(latestRow.stock);
    if (total === 0) return CONTAINER_TYPES.map(ct => ({ type: ct, pct: 0, in: 0, out: 0 }));
    return CONTAINER_TYPES.map(ct => ({
      type: ct,
      pct: Math.round((latestRow.stock[ct] / total) * 100),
      in: latestRow.inImport[ct] + latestRow.inOB[ct] + latestRow.inOnHire[ct],
      out: latestRow.outExport[ct] + latestRow.outRepo[ct] + latestRow.outFreeUse[ct] + latestRow.outOffHire[ct],
    }));
  }, [latestRow]);

  return (
    <div className="h-full overflow-y-auto p-5 md:p-6 space-y-5">

      {/* ── Header bar ── */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-4">
          {/* Month / Year Picker */}
          <div>
            <p className="text-xs text-gray-400 mb-1">Periode</p>
            <select
              value={selectedMonth}
              onChange={e => setSelectedMonth(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-sm font-semibold text-[#1a3353] cursor-pointer hover:bg-gray-50 transition-colors outline-none focus:border-[#1a3353]"
            >
              {availableMonths.map(m => {
                const [y, mo] = m.split("-");
                const monthName = new Date(Number(y), Number(mo) - 1).toLocaleDateString("id-ID", { month: "long", year: "numeric" });
                return <option key={m} value={m}>{monthName}</option>;
              })}
            </select>
          </div>
          {/* Latest date info */}
          <div>
            <p className="text-xs text-gray-400">Tanggal terbaru</p>
            <p className="text-sm font-semibold text-[#1a3353]">{latestDate ? formatDate(latestDate) : "—"}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {uploadedFileNames.length > 0 && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-50 border border-green-200 text-xs text-green-700">
              <FileSpreadsheet size={12} />
              <span className="max-w-[140px] truncate">{uploadedFileNames.length} file uploaded</span>
              <button onClick={handleClearUpload} aria-label="Tutup notifikasi upload" className="ml-1 hover:text-red-500 transition-colors">
                <X size={11} />
              </button>
            </div>
          )}
          <button
            onClick={() => {
              setExportError(null);
              void downloadTemplate().catch(error => {
                setExportError(error instanceof Error ? error.message : "Gagal mengunduh template Excel.");
              });
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-600 text-xs font-medium transition-colors"
          >
            <Download size={13} /> Template
          </button>
          <button
            onClick={() => { setShowUpload(o => !o); setUploadError(null); }}
            disabled={!databaseReady || loadingDatabase || savingUpload}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1a3353] hover:bg-[#152a44] text-white text-xs font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Upload size={13} /> {savingUpload ? "Menyimpan..." : "Upload Data"}
          </button>
          <button
            onClick={handleExport}
            disabled={!databaseReady || loadingDatabase || savingUpload}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#1a3353] text-[#1a3353] hover:bg-[#f0f4f8] text-xs font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Download size={13} /> Export Excel
          </button>
        </div>
      </div>

      {exportError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {exportError}
        </div>
      )}
      {loadingDatabase && <p className="text-xs text-gray-500">Memuat data dari database...</p>}
      {databaseError && (
        <div role="alert" className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <span>{databaseError}</span>
          <button type="button" onClick={() => void refreshDatabase()} className="font-semibold underline">Coba lagi</button>
        </div>
      )}
      {databaseReady && uploadedRecords.length > 0 && (
        <p className="text-xs text-gray-500">
          Movement ditampilkan dari database. Stok awal HTR bernilai nol jika belum diisi melalui template.
        </p>
      )}

      {/* ── Upload zone (toggled) ── */}
      {showUpload && (
        <div className="space-y-2">
          <div
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed rounded-xl p-6 flex flex-col items-center gap-3 cursor-pointer transition-all border-[#1a3353] bg-[#f0f4f8] hover:bg-gray-50"
          >
            <div className="w-12 h-12 rounded-xl bg-white flex items-center justify-center">
              <FileSpreadsheet size={22} className="text-[#1a3353]" />
            </div>
            <div className="text-center">
              <p className="text-sm font-medium text-[#1a3353]">Upload Daily Movement Data</p>
              <p className="text-xs text-gray-400 mt-1">Klik untuk pilih file Excel (.xlsx / .xls)</p>
              <p className="text-[11px] text-gray-500 mt-0.5">
                HTR IN/OUT atau template SMRT. Upload ulang mengganti arah yang sama untuk tanggal dan carrier yang sama.
                Data disimpan ke MySQL. Stok awal HTR diasumsikan nol jika belum diisi dari template.
                Upload template mengganti IN dan OUT, termasuk nilai nol.
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              disabled={!databaseReady || loadingDatabase || savingUpload}
              className="hidden"
              onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ""; }}
            />
          </div>
          {uploadError && (
            <div className="flex items-start gap-2 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
              <span>{uploadError}</span>
            </div>
          )}
        </div>
      )}

      {/* ── Carrier selector ── */}
      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        <div className="overflow-x-auto px-3 py-2">
          <div className="grid w-max grid-flow-col grid-rows-2 gap-1.5" style={{ gridAutoColumns: "auto" }}>
            <button
              onClick={() => setSelectedCarrier("ALL")}
              className={`col-span-1 row-span-2 self-stretch whitespace-nowrap px-4 text-xs font-semibold transition-colors ${
                selectedCarrier === "ALL"
                  ? "rounded-md bg-[#1a3353] text-white"
                  : "rounded-md border border-gray-200 bg-white text-[#1a3353] hover:bg-gray-50"
              }`}
            >
              Summary
            </button>
            {activeCarriers.map((carrier, index) => (
              <button
                key={carrier}
                onClick={() => setSelectedCarrier(carrier)}
                title={carrier}
                className={`whitespace-nowrap rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                  selectedCarrier === carrier
                    ? "border-[#1a3353] bg-[#1a3353] text-white"
                    : "border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50"
                }`}
              >
                {carrier}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── KPI Cards ── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KPICard
          label="Total Box IN"
          value={kpis.totalIn}
          sub={latestDate ? formatDateShort(latestDate) : ""}
          icon={TrendingUp}
        />
        <KPICard
          label="Total Box OUT"
          value={kpis.totalOut}
          sub={latestDate ? formatDateShort(latestDate) : ""}
          icon={TrendingDown}
        />
        <KPICard
          label="Total Box IN-OUT"
          value={kpis.totalInOut}
          sub="Total throughput"
          icon={Package}
        />
        <KPICard
          label="Total Box STOCK"
          value={kpis.totalStock}
          sub="Current stock level"
          icon={Package}
        />
      </div>

      <section className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-[#1a3353]">Preview workbook</h2>
            <p className="mt-0.5 text-xs text-gray-500">
              {selectedMonth
                ? new Date(`${selectedMonth}-01T00:00:00`).toLocaleDateString("id-ID", { month: "long", year: "numeric" })
                : "Pilih periode"}
              {previewLatestMovementDate ? ` · Data sampai ${formatDateShort(previewLatestMovementDate)}` : " · Belum ada movement"}
            </p>
          </div>
          <div role="tablist" aria-label="Preview sheet workbook" className="flex items-center gap-1 rounded-md bg-gray-100 p-1">
            <button
              type="button"
              role="tab"
              aria-selected={previewSheet === "movement"}
              onClick={() => setPreviewSheet("movement")}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors ${previewSheet === "movement" ? "bg-white text-[#1a3353] shadow-sm" : "text-gray-600 hover:text-gray-900"}`}
            >
              Summary-movement
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={previewSheet === "details"}
              onClick={() => setPreviewSheet("details")}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors ${previewSheet === "details" ? "bg-white text-[#1a3353] shadow-sm" : "text-gray-600 hover:text-gray-900"}`}
            >
              SUMMARY-Details
            </button>
          </div>
        </div>

        {previewSheet === "movement" ? (
          <div role="tabpanel" className="max-h-[520px] space-y-3 overflow-auto p-3">
            {SUMMARY_PREVIEW_GROUPS.map((group, groupIndex) => {
              const isFreeUse = group.inFields.length === 0;
              const total = summaryMovementTotal?.groups[groupIndex];
              const boxIn = total?.incoming.reduce((sum, value) => sum + value, 0) ?? 0;
              const boxOut = total?.outgoing.reduce((sum, value) => sum + value, 0) ?? 0;
              const teuIn = total ? total.incoming[0] + total.incoming[1] * 2 + total.incoming[2] * 2 : 0;
              const teuOut = total ? total.outgoing[0] + total.outgoing[1] * 2 + total.outgoing[2] * 2 : 0;
              const totalValues = isFreeUse
                ? [boxOut, teuOut]
                : [boxIn, boxOut, boxIn + boxOut, teuIn, teuOut, teuIn + teuOut];
              const totalLabels = isFreeUse
                ? ["TOTAL BOX", "TOTAL TEU"]
                : ["BOX IN", "BOX OUT", "TOTAL BOX", "TEU IN", "TEU OUT", "TOTAL TEU"];

              return (
                <section key={group.label} className="overflow-hidden rounded border border-gray-200">
                  <h3 className="border-b border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold text-[#1a3353]">{group.label}</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-max border-collapse text-[10px]">
                      <thead className="bg-gray-50 text-gray-700">
                        <tr>
                          <th rowSpan={2} className="border-b border-r border-gray-200 px-2 py-1.5 text-center">Year</th>
                          <th rowSpan={2} className="border-b border-r border-gray-200 px-2 py-1.5 text-center">Month</th>
                          {summaryMovementCarrierRows.map(row => (
                            <th key={row.carrier} colSpan={(group.inFields.length ? 3 : 0) + 3} className="border-b border-r border-gray-200 px-2 py-1.5 text-center font-semibold">{row.displayName}</th>
                          ))}
                          <th colSpan={totalLabels.length} className="border-b border-gray-200 bg-amber-50 px-2 py-1.5 text-center font-semibold">Total</th>
                        </tr>
                        <tr>
                          {summaryMovementCarrierRows.flatMap(row => [
                            ...(group.inFields.length ? ["IN 20'", "IN 40'", "IN 45'"].map(label => (
                              <th key={`${row.carrier}-${label}`} className="border-b border-r border-gray-200 px-2 py-1 text-center">{label}</th>
                            )) : []),
                            ...["OUT 20'", "OUT 40'", "OUT 45'"].map(label => (
                              <th key={`${row.carrier}-${label}`} className="border-b border-r border-gray-200 px-2 py-1 text-center">{label}</th>
                            )),
                          ])}
                          {totalLabels.map(label => <th key={label} className="border-b border-gray-200 bg-amber-50 px-2 py-1 text-center">{label}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="font-medium text-gray-800">
                          <td className="border-r border-gray-200 px-2 py-1.5 text-center">{selectedMonth ? Number(selectedMonth.slice(0, 4)) : "—"}</td>
                          <td className="border-r border-gray-200 px-2 py-1.5 text-center">{summaryPeriodDate ? formatDateShort(summaryPeriodDate) : "—"}</td>
                          {summaryMovementCarrierRows.flatMap(row => {
                            const values = row.groups[groupIndex];
                            return [
                              ...(group.inFields.length ? values.incoming : []),
                              ...values.outgoing,
                            ].map((value, index) => (
                              <td key={`${row.carrier}-${index}`} className="border-r border-gray-100 px-2 py-1.5 text-right tabular-nums">
                                {value === 0 ? "–" : value.toLocaleString("id-ID")}
                              </td>
                            ));
                          })}
                          {totalValues.map((value, index) => (
                            <td key={index} className="border-l border-amber-200 bg-amber-50/50 px-2 py-1.5 text-right font-semibold tabular-nums">
                              {value === 0 ? "–" : value.toLocaleString("id-ID")}
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <div role="tabpanel" className="max-h-[520px] overflow-auto">
            <table className="w-full min-w-max border-collapse text-[10px]">
              <thead className="sticky top-0 z-20 bg-gray-50 text-gray-700">
                <tr>
                  <th rowSpan={2} className="sticky left-0 z-30 border-b border-r border-gray-200 bg-gray-100 px-3 py-2 text-left">Carrier</th>
                  {DETAILS_PREVIEW_GROUPS.map(group => (
                    <th key={group.label} colSpan={group.columns.length} className="border-b border-r border-gray-200 bg-gray-100 px-2 py-2 text-center font-semibold">{group.label}</th>
                  ))}
                </tr>
                <tr>
                  {DETAILS_PREVIEW_GROUPS.flatMap(group => group.columns.map(column => (
                    <th key={`${group.label}-${column}`} className="border-b border-r border-gray-200 px-2 py-1.5 text-center">{column}</th>
                  )))}
                </tr>
              </thead>
              <tbody>
                {summaryDetailsPreview.map(row => (
                  <tr key={row.carrier} className={row.isTotal ? "bg-sky-50 font-bold text-[#1a3353]" : "odd:bg-white even:bg-gray-50/70 hover:bg-sky-50/50"}>
                    <th className={`sticky left-0 z-10 border-b border-r border-gray-200 px-3 py-1.5 text-left ${row.isTotal ? "bg-sky-50" : "bg-inherit"}`}>{row.carrier}</th>
                    {DETAILS_PREVIEW_GROUPS.flatMap(group => group.columns.map((_, index) => {
                      const value = row.values[group.start + index];
                      return (
                        <td key={`${row.carrier}-${group.label}-${index}`} className="border-b border-r border-gray-100 px-2 py-1.5 text-right tabular-nums">
                          {value === 0 ? "–" : value.toLocaleString("id-ID")}
                        </td>
                      );
                    }))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ── Main movement table ── */}
      <MovementTable rows={rows} />

      {/* ── Container type distribution ── */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
        <p className="text-sm font-semibold text-[#1a3353] mb-4">
          Distribusi Stok per Tipe Kontainer {latestDate ? `(${formatDateShort(latestDate)})` : ""}
        </p>
        <div className="space-y-3">
          {distribution.map(d => (
            <div key={d.type}>
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[#1a3353] w-20">{CONTAINER_LABELS[d.type]}</span>
                  <span className="text-[11px] text-gray-400">In: {d.in} · Out: {d.out}</span>
                </div>
                <span className="text-xs font-bold text-[#1a3353]">{d.pct}%</span>
              </div>
              <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${d.pct}%`, background: "#1a3353" }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
}
