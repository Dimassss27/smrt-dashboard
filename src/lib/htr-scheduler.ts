import { sendDailyMovementReport } from "@/lib/daily-movement-email";
import { getPreviousDate, syncHtrDate } from "@/lib/htr-sync";
import { isEmailScheduleDue } from "@/lib/email-schedule";
import { claimEmailDate, getEmailSchedule, releaseEmailDate } from "@/lib/email-schedule-store";
import { prisma } from "@/lib/prisma";

const TICK_MS = 15_000;
const state = globalThis as typeof globalThis & {
  htrScheduler?: {
    timer: ReturnType<typeof setTimeout>;
    lastRunDate: string | null;
    syncedDate: string | null;
    lastAttemptAt: number;
  };
};

function currentParts(timeZone: string): Record<string, string> {
  return Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date()).map(part => [part.type, part.value]),
  );
}

function scheduleTick(): void {
  if (state.htrScheduler) state.htrScheduler.timer = setTimeout(runTick, TICK_MS);
}

async function runTick(): Promise<void> {
  const timeZone = process.env.HTR_TIMEZONE || "Asia/Jakarta";
  try {
    const now = currentParts(timeZone);
    const today = `${now.year}-${now.month}-${now.day}`;
    const previousDate = getPreviousDate(timeZone);

    const scheduler = state.htrScheduler!;
    const hour = Number(now.hour);
    const startupCatchUp = scheduler.syncedDate !== previousDate && hour >= 6;
    const midnightRetry = hour >= 0 && hour < 6 && scheduler.lastRunDate !== today;
    const syncDue = startupCatchUp || midnightRetry;
    const canRetry = Date.now() - scheduler.lastAttemptAt >= 5 * 60 * 1000;
    if (syncDue && canRetry) {
      scheduler.lastAttemptAt = Date.now();
      try {
        const result = await syncHtrDate(previousDate);
        scheduler.lastRunDate = today;
        scheduler.syncedDate = previousDate;
        console.info("HTR daily sync completed", result);
      } catch (error) {
        console.error("HTR daily sync failed", error);
      }
    }

    const schedule = await getEmailSchedule();
    if (isEmailScheduleDue(schedule, today, `${now.hour}:${now.minute}`)) {
      try {
        const hasData = await prisma.dailyMovement.count({ where: { date: previousDate } });
        if (hasData && await claimEmailDate(today)) {
          try {
            const result = await sendDailyMovementReport(previousDate, schedule.recipients);
            console.info("Daily Movement email sent", result);
          } catch (error) {
            await releaseEmailDate(today);
            throw error;
          }
        } else if (!hasData) {
          console.warn(`Daily Movement email skipped: no data for ${previousDate}`);
        }
      } catch (error) {
        console.error("Daily Movement email failed", error);
      }
    }
  } catch (error) {
    console.error("HTR scheduler tick failed", error);
  } finally {
    scheduleTick();
  }
}

export function startHtrScheduler(): void {
  if (process.env.HTR_SCHEDULER_ENABLED === "false" || state.htrScheduler) return;
  state.htrScheduler = {
    timer: setTimeout(runTick, 0),
    lastRunDate: null,
    syncedDate: null,
    lastAttemptAt: 0,
  };
  console.info(`HTR scheduler started (${process.env.HTR_TIMEZONE || "Asia/Jakarta"})`);
}
