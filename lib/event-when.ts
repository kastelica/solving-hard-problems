import type { EventRec } from "./types";

export function eventWhen(event: EventRec, now = new Date()) {
  if (event.startsAt) return new Date(event.startsAt);
  const date = new Date(now);
  date.setDate(date.getDate() + event.dayOffset);
  date.setHours(event.hour, event.minute ?? 0, 0, 0);
  return date;
}

export function formatWhen(date: Date, options: Intl.DateTimeFormatOptions) {
  return date.toLocaleString("en-US", options);
}
