export type EmailSchedule = {
  enabled: boolean;
  time: string;
  days: number[];
  recipients: string[];
};

export function parseEmailSchedule(value: unknown): EmailSchedule | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (typeof input.enabled !== "boolean" || typeof input.time !== "string"
    || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input.time)
    || !Array.isArray(input.days) || input.days.some(day => !Number.isInteger(day) || day < 0 || day > 6)
    || new Set(input.days).size !== input.days.length
    || !Array.isArray(input.recipients) || input.recipients.length > 100
    || input.recipients.some(address => typeof address !== "string" || address.trim().length > 254
      || !/^[^\s@,;]+@[^\s@,;.]+(?:\.[^\s@,;.]+)+$/.test(address.trim()))) return null;
  const recipients = input.recipients.map(address => (address as string).trim());
  if (new Set(recipients.map(address => address.toLowerCase())).size !== recipients.length
    || (input.enabled && (!input.days.length || !recipients.length))) return null;
  return { enabled: input.enabled, time: input.time, days: [...input.days].sort(), recipients };
}

export function isEmailScheduleDue(schedule: EmailSchedule, date: string, time: string): boolean {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return schedule.enabled && schedule.time === time && schedule.days.includes(day);
}