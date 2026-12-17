import fs from "node:fs/promises";
import path from "node:path";
import nodemailer from "nodemailer";
import { prisma } from "@/lib/prisma";
import { getEmailSchedule } from "@/lib/email-schedule-store";
import { buildMovementExcel } from "@/lib/build-movement-excel";
import { CONTAINER_TYPES, type ContainerCounts, type DailyMovementRecord } from "@/types";

const ZERO: ContainerCounts = { "20": 0, "40GP": 0, "40HC": 0, "40HR": 0, "45": 0 };

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} belum dikonfigurasi.`);
  return value;
}

function list(name: string): string[] {
  return required(name).split(/[;,]/).map(v => v.trim()).filter(Boolean);
}

/** Hitung running stock dari array records yang sudah diurutkan */
function calculateStock(records: DailyMovementRecord[]): DailyMovementRecord[] {
  const byCarrier = new Map<string, DailyMovementRecord[]>();
  for (const r of records) {
    const list = byCarrier.get(r.carrier) ?? [];
    list.push(r);
    byCarrier.set(r.carrier, list);
  }
  const result: DailyMovementRecord[] = [];
  for (const [, recs] of byCarrier) {
    const sorted = [...recs].sort((a, b) => a.date.localeCompare(b.date));
    let stock = { ...sorted[0].openingStock };
    for (const rec of sorted) {
      for (const k of CONTAINER_TYPES) {
        stock[k] = stock[k]
          + rec.inImport[k] + rec.inOB[k] + rec.inOnHire[k]
          - rec.outExport[k] - rec.outRepo[k] - rec.outFreeUse[k] - rec.outOffHire[k];
      }
      result.push({ ...rec, stock: { ...stock } });
    }
  }
  return result;
}

/** Convert raw DB row to DailyMovementRecord */
function toRecord(row: Record<string, unknown>): DailyMovementRecord {
  const json = (field: string): ContainerCounts => {
    const v = row[field];
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const o = v as Record<string, unknown>;
      return {
        "20":   typeof o["20"]   === "number" ? o["20"]   : 0,
        "40GP": typeof o["40GP"] === "number" ? o["40GP"] : 0,
        "40HC": typeof o["40HC"] === "number" ? o["40HC"] : 0,
        "40HR": typeof o["40HR"] === "number" ? o["40HR"] : 0,
        "45":   typeof o["45"]   === "number" ? o["45"]   : 0,
      };
    }
    return { ...ZERO };
  };
  return {
    id: `${String(row.carrier)}-${String(row.date)}`,
    date:          String(row.date),
    carrier:       String(row.carrier),
    inImport:      json("inImport"),
    inOB:          json("inOB"),
    inOnHire:      json("inOnHire"),
    outExport:     json("outExport"),
    outRepo:       json("outRepo"),
    outFreeUse:    json("outFreeUse"),
    outOffHire:    json("outOffHire"),
    stock:         json("stock"),
    openingStock:  json("openingStock"),
  };
}

export async function sendDailyMovementReport(
  date: string,
  scheduledRecipients?: string[],
): Promise<{ date: string; recipients: number }> {
  const recipients = scheduledRecipients ?? (await getEmailSchedule()).recipients;
  if (!recipients.length) throw new Error("Penerima email belum dikonfigurasi.");

  // Ambil periode bulan dari tanggal yang dikirim
  const period = date.slice(0, 7); // "YYYY-MM"

  // Ambil semua data dari DB (semua bulan) untuk hitung opening stock yang benar
  const rawAll = await prisma.dailyMovement.findMany({ orderBy: [{ date: "asc" }, { carrier: "asc" }] });
  const allRecords = calculateStock(rawAll.map(r => toRecord(r as unknown as Record<string, unknown>)));

  // Filter records bulan yang dikirim
  const periodRecords = allRecords.filter(r => r.date.startsWith(period));

  if (periodRecords.length === 0) {
    throw new Error(`Tidak ada data movement untuk periode ${period}.`);
  }

  // Baca template dari public/templates/
  const templatePath = path.join(process.cwd(), "public", "templates", "smrt-daily-movement-template.xlsx");
  let templateBuffer: Buffer;
  try {
    templateBuffer = await fs.readFile(templatePath);
  } catch {
    throw new Error(`Template Excel tidak ditemukan: ${templatePath}. Pastikan file template ada di public/templates/.`);
  }

  // Build Excel identik dengan export dari dashboard
  const excelBuffer = await buildMovementExcel(templateBuffer, allRecords, periodRecords, period);

  // Filename
  const latestDate = periodRecords.reduce((latest, r) => r.date > latest ? r.date : latest, period);
  const filename = `SMRT_Daily_Movement_All_${latestDate}.xlsx`;

  // Kirim via SMTP
  const port = Number(process.env.SMTP_PORT || "587");
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.office365.com",
    port,
    secure: process.env.SMTP_SECURE === "true",
    auth: { user: required("SMTP_USER"), pass: required("SMTP_PASSWORD") },
    tls: { rejectUnauthorized: process.env.SMTP_TLS_REJECT_UNAUTHORIZED !== "false" },
  });
  const cc = process.env.SMTP_CC ? list("SMTP_CC") : undefined;
  const [yr, mo] = period.split("-");
  const moNames = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
  const moName = moNames[Number(mo) - 1] ?? mo;
  await transporter.sendMail({
    from: process.env.SMTP_FROM || required("SMTP_USER"),
    to: recipients,
    cc,
    subject: (process.env.SMTP_SUBJECT || "Daily Movement Report - {date}").replaceAll("{date}", date),
    text: `Terlampir Daily Movement Report untuk tanggal ${date}.\n\nPeriode: ${moName} ${yr}\n\nFile: ${filename}`,
    attachments: [{ filename, content: excelBuffer }],
  });

  return { date, recipients: recipients.length + (cc?.length ?? 0) };
}
