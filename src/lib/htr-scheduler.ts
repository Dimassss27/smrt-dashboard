import { getPreviousDate, syncHtrDate } from "@/lib/htr-sync";

const TICK_MS = 15_000;
const state = globalThis as typeof globalThis & {
  htrScheduler?: { timer: ReturnType<typeof setTimeout>; lastRunDate: string | null };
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
  if (!state.htrScheduler) return;
  state.htrScheduler.timer = setTimeout(runTick, TICK_MS);
}

async function runTick(): Promise<void> {
  const timeZone = process.env.HTR_TIMEZONE || "Asia/Jakarta";
  try {
    const now = currentParts(timeZone);
    const today = `${now.year}-${now.month}-${now.day}`;
    if (now.hour === "00" && now.minute === "00" && state.htrScheduler?.lastRunDate !== today) {
      state.htrScheduler!.lastRunDate = today;
      const date = getPreviousDate(timeZone);
      try {
        const result = await syncHtrDate(date);
        console.info("HTR daily sync completed", result);
      } catch (error) {
        console.error("HTR daily sync failed", error);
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
  state.htrScheduler = { timer: setTimeout(runTick, 0), lastRunDate: null };
  console.info(`HTR scheduler started (${process.env.HTR_TIMEZONE || "Asia/Jakarta"})`);
}
