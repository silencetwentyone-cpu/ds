export const WEEKDAYS = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"] as const;

export const WEEKDAYS_FULL = [
  "понедельник",
  "вторник",
  "среда",
  "четверг",
  "пятница",
  "суббота",
  "воскресенье",
] as const;

const MONTHS = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
];

const MONTHS_NOM = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
];

export function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y || 1970, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function todayISO(now = new Date()): string {
  return toISO(now);
}

export function nowMinutes(now = new Date()): number {
  return now.getHours() * 60 + now.getMinutes();
}

export function addDays(iso: string, n: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

export function weekdayMon(iso: string): number {
  return (parseISODate(iso).getDay() + 6) % 7;
}

export function mondayOf(iso: string): string {
  return addDays(iso, -weekdayMon(iso));
}

export function sundayOf(iso: string): string {
  return addDays(mondayOf(iso), 6);
}

export function cmp(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function clampDate(iso: string, start: string, end: string): string {
  if (iso < start) return start;
  if (iso > end) return end;
  return iso;
}

export function eachDate(start: string, end: string): string[] {
  if (!start || !end || end < start) return [];
  const out: string[] = [];
  let cursor = start;
  let guard = 0;
  while (cursor <= end && guard < 800) {
    out.push(cursor);
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return out;
}

export function monthBounds(iso: string): { start: string; end: string; name: string } {
  const d = parseISODate(iso);
  const start = toISO(new Date(d.getFullYear(), d.getMonth(), 1, 12));
  const end = toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12));
  return { start, end, name: `${MONTHS_NOM[d.getMonth()]} ${d.getFullYear()}` };
}

export function formatDay(iso: string): string {
  const d = parseISODate(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function formatDayLong(iso: string): string {
  const d = parseISODate(iso);
  const wd = WEEKDAYS_FULL[weekdayMon(iso)];
  return `${wd}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function formatShort(iso: string): string {
  const d = parseISODate(iso);
  return `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function parseMinutes(hhmm: string): number {
  const [h, m] = (hhmm || "").split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return Number.NaN;
  return h * 60 + m;
}

export function durationMin(start: string, end: string): number {
  const a = parseMinutes(start);
  const b = parseMinutes(end);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 0;
  return b - a;
}

export function formatHours(min: number): string {
  if (!Number.isFinite(min) || min < 0) return "—";
  const rounded = Math.round(min);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h <= 0) return `${m} м`;
  if (m === 0) return `${h} ч`;
  return `${h} ч ${m} м`;
}

export function formatPct(ratio: number | null, signed = false): string {
  if (ratio === null || !Number.isFinite(ratio)) return "—";
  const rounded = Math.round(ratio * 1000) / 10;
  const abs = Math.abs(rounded);
  const body = Number.isInteger(abs) ? String(abs) : abs.toFixed(1);
  if (!signed) return `${rounded < 0 ? "−" : ""}${body}%`;
  if (rounded > 0) return `+${body}%`;
  if (rounded < 0) return `−${body}%`;
  return "0%";
}

export function formatExact(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return "—";
  const rounded = Math.round(n * 10) / 10;
  const body = Math.abs(rounded).toFixed(1);
  return rounded < 0 ? `−${body}` : body;
}

export function uid(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export type Academic = { name: string; start: string; end: string; session: string };

/** December 2026 is inside the path either way. The stage after it is 720 days, so the whole path is longer than 720. */
export const LAUNCH_START = "2026-12-01";
/** 720 days of the stage itself, beginning 1 January 2027. December sits before them. */
export const STAGE_START = "2027-01-01";
export const STAGE_DAYS = 720;

export function stageEndDate(): string {
  return addDays(STAGE_START, STAGE_DAYS - 1);
}

/** University half: autumn 1 Sep–31 Jan, spring 1 Feb–30 Jun. July–August stays inside spring so the book does not lock. */
export function academicTerm(iso: string): Academic {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  if (m >= 9) return { name: `Осенний ${y}`, start: `${y}-09-01`, end: `${y + 1}-01-31`, session: `${y + 1}-01-15` };
  if (m === 1) return { name: `Осенний ${y - 1}`, start: `${y - 1}-09-01`, end: `${y}-01-31`, session: `${y}-01-15` };
  if (m >= 2 && m <= 6) return { name: `Весенний ${y}`, start: `${y}-02-01`, end: `${y}-06-30`, session: `${y}-06-15` };
  return { name: `Весенний ${y}`, start: `${y}-02-01`, end: `${y}-08-31`, session: `${y}-06-15` };
}

export function nextAcademic(end: string): Academic {
  const day = addDays(end, 1);
  const m = Number(day.slice(5, 7));
  if (m === 7 || m === 8) {
    const y = Number(day.slice(0, 4));
    return { name: `Осенний ${y}`, start: `${y}-09-01`, end: `${y + 1}-01-31`, session: `${y + 1}-01-15` };
  }
  return academicTerm(day);
}
