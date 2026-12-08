export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startHtrScheduler } = await import("@/lib/htr-scheduler");
    startHtrScheduler();
  }
}
