import ExcelJS from "exceljs";
import nodemailer from "nodemailer";
import { prisma } from "@/lib/prisma";
import { getEmailSchedule } from "@/lib/email-schedule-store";
import { CONTAINER_TYPES } from "@/types";

const movementFields = [
  ["IN Import", "inImport"],
  ["IN OB", "inOB"],
  ["IN On Hire", "inOnHire"],
  ["OUT Export", "outExport"],
  ["OUT Repo", "outRepo"],
  ["OUT Free Use", "outFreeUse"],
  ["OUT Off Hire", "outOffHire"],
] as const;

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} belum dikonfigurasi.`);
  return value;
}

function list(name: string): string[] {
  return required(name).split(/[;,]/).map(value => value.trim()).filter(Boolean);
}

function count(row: Record<string, unknown>, field: string, type: string): number {
  const value = row[field];
  if (!value || typeof value !== "object" || Array.isArray(value)) return 0;
  const count = (value as Record<string, unknown>)[type];
  return typeof count === "number" ? count : 0;
}

export async function sendDailyMovementReport(date: string, scheduledRecipients?: string[]): Promise<{ date: string; recipients: number }> {
  const recipients = scheduledRecipients ?? (await getEmailSchedule()).recipients;
  if (!recipients.length) throw new Error("Penerima email belum dikonfigurasi.");
  const rows = await prisma.dailyMovement.findMany({
    where: { date },
    orderBy: { carrier: "asc" },
  });
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Daily Movement");
  sheet.addRow(["Daily Movement Report"]);
  sheet.addRow(["Date", date]);
  sheet.addRow([]);
  const headers = ["Carrier", ...movementFields.flatMap(([label]) => CONTAINER_TYPES.map(type => `${label} ${type}`))];
  sheet.addRow(headers);
  for (const row of rows) {
    const values: (string | number)[] = [row.carrier];
    for (const [, field] of movementFields) {
      for (const type of CONTAINER_TYPES) values.push(count(row as Record<string, unknown>, field, type));
    }
    sheet.addRow(values);
  }
  if (rows.length === 0) sheet.addRow(["Tidak ada data movement untuk tanggal ini."]);
  sheet.getRow(1).font = { bold: true, size: 14 };
  sheet.getRow(4).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 4 }];
  sheet.columns.forEach(column => { column.width = 16; });
  const attachment = Buffer.from(await workbook.xlsx.writeBuffer());

  const port = Number(process.env.SMTP_PORT || "587");
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.office365.com",
    port,
    secure: process.env.SMTP_SECURE === "true",
    auth: { user: required("SMTP_USER"), pass: required("SMTP_PASSWORD") },
    tls: { rejectUnauthorized: process.env.SMTP_TLS_REJECT_UNAUTHORIZED !== "false" },
  });
  const cc = process.env.SMTP_CC ? list("SMTP_CC") : undefined;
  await transporter.sendMail({
    from: process.env.SMTP_FROM || required("SMTP_USER"),
    to: recipients,
    cc,
    subject: (process.env.SMTP_SUBJECT || "Daily Movement Report - {date}").replaceAll("{date}", date),
    text: `Terlampir Daily Movement Report untuk tanggal ${date}.`,
    attachments: [{ filename: `daily-movement-${date}.xlsx`, content: attachment }],
  });
  return { date, recipients: recipients.length + (cc?.length ?? 0) };
}
