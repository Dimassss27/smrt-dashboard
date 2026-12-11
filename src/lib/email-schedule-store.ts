import { prisma } from "@/lib/prisma";
import { parseEmailSchedule, type EmailSchedule } from "@/lib/email-schedule";

const SCHEDULE_ID = 1;

export async function getEmailSchedule(): Promise<EmailSchedule> {
  const recipients = (process.env.SMTP_TO || "").split(/[;,]/).map(value => value.trim()).filter(Boolean);
  const defaults = parseEmailSchedule({
    enabled: recipients.length > 0,
    time: "07:00",
    days: [0, 1, 2, 3, 4, 5, 6],
    recipients,
  });
  const row = await prisma.dailyMovementEmailSchedule.upsert({
    where: { id: SCHEDULE_ID },
    create: { id: SCHEDULE_ID, ...(defaults ?? { enabled: false, time: "07:00", days: [0, 1, 2, 3, 4, 5, 6], recipients: [] }) },
    update: {},
  });
  const schedule = parseEmailSchedule(row);
  if (!schedule) throw new Error("Pengaturan jadwal email tidak valid.");
  return schedule;
}

export async function saveEmailSchedule(schedule: EmailSchedule): Promise<void> {
  await prisma.dailyMovementEmailSchedule.upsert({
    where: { id: SCHEDULE_ID },
    create: { id: SCHEDULE_ID, ...schedule },
    update: schedule,
  });
}

export async function claimEmailDate(date: string): Promise<boolean> {
  const result = await prisma.dailyMovementEmailSchedule.updateMany({
    where: { id: SCHEDULE_ID, OR: [{ lastSentDate: null }, { lastSentDate: { lt: date } }] },
    data: { lastSentDate: date },
  });
  return result.count === 1;
}

export async function releaseEmailDate(date: string): Promise<void> {
  await prisma.dailyMovementEmailSchedule.updateMany({
    where: { id: SCHEDULE_ID, lastSentDate: date },
    data: { lastSentDate: null },
  });
}