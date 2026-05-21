const pad = (value: number) => value.toString().padStart(2, "0");

export function getTimeZoneParts(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    weekday: "long",
  });

  const parts = formatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour: Number(get("hour")),
    minute: Number(get("minute")),
    second: Number(get("second")),
    weekday: get("weekday"),
  };
}

export function getLocalDayKey(date: Date, timeZone: string) {
  const parts = getTimeZoneParts(date, timeZone);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

function getUtcDateFromTimeZoneParts(date: Date, timeZone: string) {
  const parts = getTimeZoneParts(date, timeZone);
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second));
}

export function getDayBoundsInZone(date: Date, timeZone: string) {
  const local = getUtcDateFromTimeZoneParts(date, timeZone);
  const startUtcGuess = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 0, 0, 0, 0);
  const offsetMs = local.getTime() - date.getTime();
  const start = new Date(startUtcGuess - offsetMs);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);

  return { start, end };
}

export function getDisplayDate(date: Date, timeZone: string) {
  const parts = getTimeZoneParts(date, timeZone);
  return `${pad(parts.month)}-${pad(parts.day)}-${parts.year}`;
}

export function formatTimeInZone(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

export function formatDateTimeInZone(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

export function getThemeForTime(date: Date, timeZone: string): "day" | "night" {
  const { hour } = getTimeZoneParts(date, timeZone);
  return hour >= 7 && hour < 19 ? "day" : "night";
}
