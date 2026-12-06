const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Local calendar date as YYYY-MM-DD. */
export function ymd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function isYmd(s: string): boolean {
  if (!YMD_RE.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function addDays(d: Date, n: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
}

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/**
 * Accepts: YYYY-MM-DD, "today", "tomorrow", "+3d", "+2w", or a weekday ("fri" = next Friday).
 * Throws on anything else so bad input never silently becomes a wrong date.
 */
export function parseDateInput(input: string, now: Date): string {
  const s = input.trim().toLowerCase();
  if (isYmd(s)) return s;
  if (s === "today") return ymd(now);
  if (s === "tomorrow") return ymd(addDays(now, 1));
  const rel = /^\+(\d+)([dw])$/.exec(s);
  if (rel) return ymd(addDays(now, Number(rel[1]) * (rel[2] === "w" ? 7 : 1)));
  const wd = WEEKDAYS.indexOf(s.slice(0, 3));
  if (wd >= 0 && s.length >= 3) {
    const delta = (wd - now.getDay() + 7) % 7 || 7;
    return ymd(addDays(now, delta));
  }
  throw new Error(`Can't read date "${input}". Use YYYY-MM-DD, today, tomorrow, +3d, +2w or a weekday.`);
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}
