/**
 * Display helpers. Times are shown in the BROWSER's time zone. (The API stores UTC; property
 * time zones are used server-side for "today" analytics in Phase 5.)
 */
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const dateOnly = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

export const formatDateTime = (iso: string | null | undefined) => (iso ? dateTime.format(new Date(iso)) : "—");
export const formatDate = (iso: string | null | undefined) => (iso ? dateOnly.format(new Date(iso)) : "—");

/** "2026-12-08T15:30" (the value format of <input type="datetime-local">) → ISO string in UTC. */
export function localInputToIso(value: string): string {
  return new Date(value).toISOString();
}

/** ISO → "2026-12-08T15:30" for <input type="datetime-local">, in the browser's time zone. */
export function isoToLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Start and end of the browser's "today", as ISO strings, for ?from=&to= filters. */
export function todayRange(): { from: string; to: string } {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { from: start.toISOString(), to: end.toISOString() };
}

/** "YYYY-MM-DD" (an <input type="date"> value) → ISO at local midnight. */
export function dateInputToIso(value: string, endOfDay = false): string {
  const d = new Date(`${value}T00:00:00`);
  if (endOfDay) d.setDate(d.getDate() + 1);
  return d.toISOString();
}

export const humanize = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replaceAll("_", " ");
