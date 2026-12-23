import {
  addDays,
  durationMin,
  eachDate,
  mondayOf,
  monthBounds,
  nowMinutes,
  parseISODate,
  parseMinutes,
  LAUNCH_START,
  stageEndDate,
  sundayOf,
  todayISO,
  toISO,
  weekdayMon,
} from "./dates";
import type { DrainKind, Mark, Semester, Slot, State, Subject, Task, TaskStatus } from "./types";

export type Kind = "upcoming" | "done" | "part" | "excused" | "moved" | "miss" | "blank";

export type Occurrence = {
  date: string;
  slot: Slot;
  mark: Mark | null;
  kind: Kind;
};

export type Metrics = {
  declared: boolean;
  attendance: number | null;
  planMinutes: number;
  factMinutes: number;
  mismatch: number | null;
  gradeExact: number | null;
  gradeRounded: number | null;
  drawdown: number | null;
  misses: number;
  streak: number;
  drought: number;
  controlsOnTime: number;
  controlsDue: number;
  sessionAvg: number | null;
};

export type Achievement = {
  id: string;
  date: string;
  title: string;
  subjectId: string;
};

export function slotActive(slot: Slot, date: string): boolean {
  if (date < slot.activeFrom) return false;
  if (slot.activeTo && date > slot.activeTo) return false;
  return weekdayMon(date) === slot.day;
}

export function semesterContaining(state: State, date: string): Semester | null {
  const hits = state.semesters.filter((s) => date >= s.start && date <= s.end);
  if (!hits.length) return null;
  return hits.sort((a, b) => (a.start < b.start ? 1 : -1))[0] ?? null;
}

export function currentSemester(state: State, today = todayISO()): Semester | null {
  if (state.viewSemesterId) {
    return state.semesters.find((s) => s.id === state.viewSemesterId) ?? semesterContaining(state, today);
  }
  return semesterContaining(state, today) ?? latestSemester(state);
}

export function latestSemester(state: State): Semester | null {
  if (!state.semesters.length) return null;
  return [...state.semesters].sort((a, b) => (a.end < b.end ? 1 : -1))[0] ?? null;
}

export function isArchive(sem: Semester, today = todayISO()): boolean {
  return today > sem.end || today < sem.start;
}

function markFor(marks: Mark[], date: string, slot: Pick<Slot, "id" | "subjectId" | "start">): Mark | null {
  return (
    marks.find((m) => m.date === date && m.slotId === slot.id) ??
    marks.find((m) => m.date === date && m.subjectId === slot.subjectId && m.start === slot.start) ??
    null
  );
}

export function classify(
  date: string,
  end: string,
  mark: Mark | null,
  today: string,
  nowMin: number,
): Kind {
  if (mark?.status === "done") return "done";
  if (mark?.status === "part") return "part";
  if (mark?.status === "excused") return "excused";
  if (mark?.status === "miss") return "miss";
  if (mark?.status === "moved") {
    return today >= sundayOf(date) ? "miss" : "moved";
  }
  if (date > today) return "upcoming";
  if (date < today) return "miss";
  const endMin = parseMinutes(end);
  if (!Number.isFinite(endMin) || nowMin < endMin) return "upcoming";
  return "miss";
}

export function occurrencesIn(
  slots: Slot[],
  marks: Mark[],
  subjectId: string,
  from: string,
  to: string,
  today: string,
  nowMin: number,
): Occurrence[] {
  if (!from || !to || to < from) return [];
  const out: Occurrence[] = [];
  for (const date of eachDate(from, to)) {
    for (const slot of slots) {
      if (slot.subjectId !== subjectId) continue;
      if (slot.capture === "release") continue;
      if (!slotActive(slot, date)) continue;
      const mark = markFor(marks, date, slot);
      out.push({
        date,
        slot,
        mark,
        kind: classify(date, slot.end, mark, today, nowMin),
      });
    }
  }
  return out;
}

function periodEnd(sem: Semester, asOf: string): string {
  return asOf < sem.end ? asOf : sem.end;
}

function attendanceBase(attendance: number): number {
  // Bands round to 5 / 4 / 3 / 2. Inside a band the exact grade moves,
  // so 96% is 4.8 and 70% is 3.1 — the drawdown is a real step, not a jump.
  if (attendance >= 0.9) return 4.5 + Math.min(1, (attendance - 0.9) / 0.1) * 0.5;
  if (attendance >= 0.75) return 3.5 + Math.min(1, (attendance - 0.75) / 0.15) * 0.9;
  if (attendance >= 0.6) return 2.5 + Math.min(1, (attendance - 0.6) / 0.15) * 0.9;
  return 2 + Math.max(0, Math.min(1, attendance / 0.6)) * 0.44;
}

function owedSlot(date: string, end: string, asOf: string, nowMin: number): boolean {
  if (date < asOf) return true;
  if (date > asOf) return false;
  const endMin = parseMinutes(end);
  return Number.isFinite(endMin) && nowMin >= endMin;
}

function coreMetrics(
  state: State,
  subject: Subject,
  sem: Semester,
  asOf: string,
  nowMin: number,
): Omit<Metrics, "drawdown"> {
  const end = periodEnd(sem, asOf);
  const occ = occurrencesIn(state.slots, state.marks, subject.id, sem.start, end, asOf, nowMin);
  const planMinutes = occ.reduce((sum, o) => {
    if (!owedSlot(o.date, o.slot.end, asOf, nowMin)) return sum;
    return sum + durationMin(o.slot.start, o.slot.end);
  }, 0);
  const factMarks = state.marks.filter(
    (m) =>
      m.subjectId === subject.id &&
      m.status === "done" &&
      m.date >= sem.start &&
      m.date <= end &&
      !isReleaseFact(state, m),
  );
  const factMinutes = factMarks.reduce((sum, m) => sum + (Number.isFinite(m.minutes) ? m.minutes : 0), 0);
  const plannedInTerm = occurrencesIn(state.slots, state.marks, subject.id, sem.start, sem.end, asOf, nowMin);
  const declared = plannedInTerm.length > 0 || factMinutes > 0;

  const resolved = occ.filter((o) => o.kind === "done" || o.kind === "part" || o.kind === "excused" || o.kind === "miss");
  const doneCount = resolved.filter((o) => o.kind === "done").length;
  const attendance = resolved.length ? doneCount / resolved.length : null;
  const mismatch = planMinutes > 0 ? (factMinutes - planMinutes) / planMinutes : null;
  const misses = occ.filter((o) => o.kind === "miss").length;

  const dueControls = state.tasks.filter(
    (t) =>
      t.subjectId === subject.id &&
      t.weight === "control" &&
      t.due >= sem.start &&
      t.due <= end,
  );
  const controlsOnTime = dueControls.filter(
    (t) => t.status === "done" && t.doneDate && t.doneDate <= t.due,
  ).length;
  const controlsDue = dueControls.length;

  const graded = factMarks.filter((m) => m.grade != null && m.grade >= 1 && m.grade <= 5);
  const sessionAvg = graded.length
    ? graded.reduce((s, m) => s + (m.grade as number), 0) / graded.length
    : null;

  let gradeExact: number | null = null;
  if (attendance !== null) {
    const base = attendanceBase(attendance);
    let score = base;
    if (controlsDue > 0 && controlsOnTime / controlsDue < 0.5) score -= 1;
    if (attendance >= 0.6 && sessionAvg !== null && sessionAvg >= 4.5) score += 1;
    score = Math.min(5, Math.max(2, score));
    gradeExact = Math.round(score * 10) / 10;
  }

  return {
    declared,
    attendance,
    planMinutes,
    factMinutes,
    mismatch,
    gradeExact,
    gradeRounded: gradeExact === null ? null : Math.round(gradeExact),
    misses,
    streak: streakOf(state, subject.id, sem, asOf, true),
    drought: streakOf(state, subject.id, sem, asOf, false),
    controlsOnTime,
    controlsDue,
    sessionAvg,
  };
}

function drawdownOf(
  state: State,
  subject: Subject,
  sem: Semester,
  asOf: string,
  current: number | null,
): number | null {
  if (current === null) return null;
  const end = periodEnd(sem, asOf);
  let best = current;
  let sunday = sundayOf(sem.start);
  let guard = 0;
  while (sunday < end && guard < 80) {
    if (sunday >= sem.start) {
      const past = coreMetrics(state, subject, sem, sunday, 24 * 60).gradeExact;
      if (past !== null && past > best) best = past;
    }
    sunday = addDays(sunday, 7);
    guard += 1;
  }
  const drop = Math.round((best - current) * 10) / 10;
  return drop > 0 ? drop : 0;
}

export function subjectMetrics(
  state: State,
  subject: Subject,
  sem: Semester,
  asOf: string,
  nowMin = nowMinutes(),
): Metrics {
  const clock = asOf < todayISO() ? 24 * 60 : nowMin;
  const core = coreMetrics(state, subject, sem, asOf, clock);
  return {
    ...core,
    drawdown: drawdownOf(state, subject, sem, asOf, core.gradeExact),
  };
}

function isReleaseFact(state: State, mark: Mark): boolean {
  if (!mark.slotId) return false;
  return state.slots.some((slot) => slot.id === mark.slotId && slot.capture === "release");
}

function hasDone(state: State, subjectId: string, date: string): boolean {
  return state.marks.some((m) => m.subjectId === subjectId && m.date === date && m.status === "done" && !isReleaseFact(state, m));
}

function streakOf(state: State, subjectId: string, sem: Semester, asOf: string, doneStreak: boolean): number {
  const end = periodEnd(sem, asOf);
  if (doneStreak) {
    let cursor = hasDone(state, subjectId, end) ? end : addDays(end, -1);
    let n = 0;
    while (cursor >= sem.start && hasDone(state, subjectId, cursor)) {
      n += 1;
      cursor = addDays(cursor, -1);
    }
    return n;
  }
  if (hasDone(state, subjectId, end)) return 0;
  let cursor = end;
  let n = 0;
  while (cursor >= sem.start && !hasDone(state, subjectId, cursor)) {
    n += 1;
    cursor = addDays(cursor, -1);
  }
  return n;
}

export function lifeGrade(
  rows: { weight: number; gradeExact: number | null; declared: boolean }[],
): { exact: number | null; rounded: number | null } {
  const used = rows.filter((r) => r.declared && r.gradeExact !== null);
  const weight = used.reduce((s, r) => s + r.weight, 0);
  if (!weight) return { exact: null, rounded: null };
  const exact = used.reduce((s, r) => s + (r.gradeExact as number) * r.weight, 0) / weight;
  return { exact: Math.round(exact * 10) / 10, rounded: Math.round(exact) };
}

export type WeekPoint = { weekStart: string; exact: number | null };

export function lifeByWeek(state: State, sem: Semester, asOf: string): WeekPoint[] {
  const end = periodEnd(sem, asOf);
  const points: WeekPoint[] = [];
  let monday = mondayOf(sem.start);
  let guard = 0;
  while (monday <= end && guard < 80) {
    const sunday = addDays(monday, 6);
    const at = sunday < end ? sunday : end;
    if (at >= sem.start) {
      const rows = state.subjects.map((subject) => {
        const m = subjectMetrics(state, subject, sem, at);
        return { weight: subject.weight, gradeExact: m.gradeExact, declared: m.declared };
      });
      points.push({ weekStart: monday < sem.start ? sem.start : monday, exact: lifeGrade(rows).exact });
    }
    monday = addDays(monday, 7);
    guard += 1;
  }
  return points;
}

export function daySlots(
  state: State,
  date: string,
  today = todayISO(),
  nowMin = nowMinutes(),
): Occurrence[] {
  const out: Occurrence[] = [];
  for (const slot of state.slots) {
    if (!slotActive(slot, date)) continue;
    const subject = state.subjects.find((s) => s.id === slot.subjectId);
    if (!subject || subject.hidden) continue;
    const mark = markFor(state.marks, date, slot);
    let kind = classify(date, slot.end, mark, today, nowMin);
    if (slot.capture === "free" && kind === "miss") kind = "upcoming";
    out.push({
      date,
      slot,
      mark,
      kind,
    });
  }
  return out.sort((a, b) => parseMinutes(a.slot.start) - parseMinutes(b.slot.start));
}

/** Standing week: open pairs stay visible on past days, without counting as a miss. */
export function visibleDay(
  state: State,
  date: string,
  today = todayISO(),
  nowMin = nowMinutes(),
): Occurrence[] {
  const out: Occurrence[] = [];
  const openSubjects = new Set(
    state.slots.filter((slot) => !slot.activeTo && weekdayMon(date) === slot.day).map((slot) => slot.subjectId),
  );
  for (const slot of state.slots) {
    if (weekdayMon(date) !== slot.day) continue;
    if (slot.activeTo && (date < slot.activeFrom || date > slot.activeTo || openSubjects.has(slot.subjectId))) continue;
    const subject = state.subjects.find((s) => s.id === slot.subjectId);
    if (!subject || subject.hidden) continue;
    const mark = markFor(state.marks, date, slot);
    let kind = classify(date, slot.end, mark, today, nowMin);
    if (!mark && date < slot.activeFrom) kind = "blank";
    if (slot.capture === "free" && kind === "miss") kind = "upcoming";
    out.push({ date, slot, mark, kind });
  }
  return out.sort((a, b) => parseMinutes(a.slot.start) - parseMinutes(b.slot.start));
}

export type Span = "week" | "month" | "quarter" | "stage";

export type Overview = {
  label: string;
  slots: number;
  done: number;
  missed: number;
  attendance: number | null;
  sleep: {
    nights: number;
    onTime: number;
    late: number;
    avg: string | null;
    avgLag: number | null;
    rows: { date: string; at: string; lag: number }[];
  };
  bodyDone: number;
  bodyPlanned: number;
  basisYes: number;
  basisNo: number;
  moneyPlus: number;
  moneyMinus: number;
  moneyWork: number;
  moneyDays: number;
  drains: { kind: DrainKind; count: number }[];
  names: { text: string; count: number }[];
  lifted: string[];
  pages: number;
  books: string[];
  moments: string[];
  thoughts: string[];
};

export function overview(state: State, sem: Semester, today: string, span: Span, nowMin = nowMinutes()): Overview {
  const bounds = spanBounds(span, today, sem);
  const factEnd = bounds.end > today ? today : bounds.end;
  const pace = pairWindow(state, bounds.start, bounds.end, today, nowMin, undefined, span === "stage");
  const marks = state.marks.filter((m) => m.date >= bounds.start && m.date <= factEnd && m.status === "done");
  const sleepRows = marks
    .filter((m) => m.detail?.sleptAt)
    .map((m) => ({ date: m.date, at: m.detail.sleptAt, lag: parseMinutes(m.detail.sleptAt) - parseMinutes("22:00") }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const avgMin = sleepRows.length
    ? Math.round(sleepRows.reduce((s, r) => s + parseMinutes(r.at), 0) / sleepRows.length)
    : null;
  const avgLag = sleepRows.length
    ? Math.round(sleepRows.reduce((s, r) => s + r.lag, 0) / sleepRows.length)
    : null;
  const drainCount = new Map<DrainKind, number>([["habit", 0], ["person", 0], ["mood", 0], ["other", 0]]);
  const nameCount = new Map<string, number>();
  let basisYes = 0;
  let basisNo = 0;
  let moneyPlus = 0;
  let moneyMinus = 0;
  let moneyWork = 0;
  let moneyDays = 0;
  let pages = 0;
  const books: string[] = [];
  const moments: string[] = [];
  const thoughts: string[] = [];
  const lifted: string[] = [];
  for (const mark of marks) {
    const d = mark.detail;
    if (!d) continue;
    if (d.tradeBasis === true) basisYes += 1;
    if (d.tradeBasis === false) basisNo += 1;
    const club = moneyOf(d.clubUsd);
    if (d.clubSign && club) {
      moneyDays += 1;
      if (d.clubSign === "+") moneyPlus += club;
      else moneyMinus += club;
    }
    const wage = moneyOf(d.workUsd);
    if (wage) moneyWork += wage;
    for (const drain of d.drains) {
      drainCount.set(drain.kind, (drainCount.get(drain.kind) ?? 0) + 1);
      const text = drain.comment.trim();
      if (text) nameCount.set(text, (nameCount.get(text) ?? 0) + 1);
    }
    if (d.lifted.trim()) lifted.push(d.lifted.trim());
    if (d.thought.trim()) thoughts.push(d.thought.trim());
    const pageCount = d.pages ?? (mark.volume && d.book ? mark.volume : null);
    if (pageCount) pages += pageCount;
    if (d.book && !books.includes(d.book)) books.push(d.book);
    for (const moment of d.moments) {
      if (moment.text.trim()) moments.push(moment.text.trim());
    }
  }
  return {
    label: bounds.label,
    slots: pace.total,
    done: pace.done,
    missed: pace.missed,
    attendance: pace.total ? pace.done / pace.total : null,
    sleep: {
      nights: sleepRows.length,
      onTime: sleepRows.filter((r) => r.lag <= 0).length,
      late: sleepRows.filter((r) => r.lag > 0).length,
      avg: avgMin === null ? null : hhmm(avgMin),
      avgLag,
      rows: sleepRows.slice(0, 7),
    },
    bodyDone: pace.bodyDone,
    bodyPlanned: pace.bodyPlanned,
    basisYes,
    basisNo,
    moneyPlus,
    moneyMinus,
    moneyWork,
    moneyDays,
    drains: [...drainCount.entries()].map(([kind, count]) => ({ kind, count })),
    names: [...nameCount.entries()].map(([text, count]) => ({ text, count })).sort((a, b) => b.count - a.count).slice(0, 5),
    lifted: lifted.slice(-3).reverse(),
    pages,
    books: books.slice(0, 4),
    moments: moments.slice(-3).reverse(),
    thoughts: thoughts.slice(-3).reverse(),
  };
}

export function disciplinePace(
  state: State,
  subjectId: string,
  sem: Semester,
  today: string,
  span: Span,
  nowMin: number,
): { done: number; total: number } {
  const bounds = spanBounds(span, today, sem);
  const full = span === "stage";
  const end = full || bounds.end <= today ? bounds.end : today;
  const pace = pairWindow(state, bounds.start, end, today, nowMin, subjectId, full);
  return { done: pace.done, total: pace.total };
}

const PAIR_RANK: Record<string, number> = { done: 4, part: 3, excused: 2, miss: 1 };

/** Owed pairs in a window. On the stage the whole path counts, including December and the days still ahead. */
export function pairWindow(
  state: State,
  from: string,
  to: string,
  today: string,
  nowMin: number,
  subjectId?: string,
  full = false,
): { done: number; total: number; missed: number; bodyDone: number; bodyPlanned: number } {
  const best = new Map<string, Occurrence>();
  if (from && to && to >= from) {
    for (const date of eachDate(from, to)) {
      if (!full && date > today) continue;
      const clock = date < today ? 24 * 60 : nowMin;
      const rows = full ? pathSlots(state, date, today, clock) : daySlots(state, date, today, clock);
      for (const item of rows) {
        if (subjectId && item.slot.subjectId !== subjectId) continue;
        if (item.slot.capture === "free") continue;
        if (item.kind === "moved") continue;
        if (!full && (item.kind === "upcoming" || item.kind === "blank")) continue;
        const key = `${date}|${item.slot.subjectId}|${item.slot.start}`;
        const prev = best.get(key);
        if (!prev || (PAIR_RANK[item.kind] ?? 0) > (PAIR_RANK[prev.kind] ?? 0)) best.set(key, item);
      }
    }
  }
  let done = 0;
  let missed = 0;
  let bodyDone = 0;
  let bodyPlanned = 0;
  for (const item of best.values()) {
    if (item.kind === "done") done += 1;
    if (item.kind === "miss") missed += 1;
    if (item.slot.capture === "body" && item.kind !== "excused" && item.kind !== "upcoming" && item.kind !== "blank") {
      bodyPlanned += 1;
      if (item.kind === "done") bodyDone += 1;
    }
  }
  return { done, total: best.size, missed, bodyDone, bodyPlanned };
}

export function spanBounds(span: Span, today: string, _sem?: Semester): { start: string; end: string; label: string } {
  if (span === "week") return { start: mondayOf(today), end: today, label: "Эта неделя" };
  if (span === "month") {
    const month = monthBounds(today);
    return { start: month.start, end: today, label: month.name };
  }
  if (span === "quarter") {
    const date = parseISODate(today);
    const q = Math.floor(date.getMonth() / 3);
    const start = toISO(new Date(date.getFullYear(), q * 3, 1, 12));
    const roman = ["I", "II", "III", "IV"][q] ?? "";
    return { start, end: today, label: `${roman} квартал` };
  }
  return { start: LAUNCH_START, end: stageEndDate(), label: "Этап" };
}

function occurrence(state: State, date: string, slot: Slot, today: string, nowMin: number): Occurrence {
  const mark = markFor(state.marks, date, slot);
  let kind = classify(date, slot.end, mark, today, nowMin);
  if (!mark && date < slot.activeFrom) kind = "blank";
  if (slot.capture === "free" && kind === "miss") kind = "upcoming";
  return { date, slot, mark, kind };
}

/** Before a slot was written, the open week still stands on the path. It is not a miss. */
function pathSlots(state: State, date: string, today: string, nowMin: number): Occurrence[] {
  const visible = (slot: Slot) => {
    const subject = state.subjects.find((s) => s.id === slot.subjectId);
    return !!subject && !subject.hidden;
  };
  const live = state.slots.filter((slot) => slotActive(slot, date) && visible(slot));
  const slots = live.length
    ? live
    : state.slots.filter((slot) => !slot.activeTo && weekdayMon(date) === slot.day && visible(slot));
  return slots.map((slot) => occurrence(state, date, slot, today, nowMin));
}

function moneyOf(raw: string): number {
  const cleaned = String(raw || "").replace(/\s/g, "").replace(",", ".").replace(/[^0-9.]/g, "");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function hhmm(min: number): string {
  const h = Math.floor((((min % (24 * 60)) + 24 * 60) % (24 * 60)) / 60);
  const m = ((min % 60) + 60) % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function conflictsOn(occ: Occurrence[]): Set<string> {
  const ids = new Set<string>();
  for (let i = 0; i < occ.length; i += 1) {
    for (let j = i + 1; j < occ.length; j += 1) {
      const a0 = parseMinutes(occ[i]!.slot.start);
      const a1 = parseMinutes(occ[i]!.slot.end);
      const b0 = parseMinutes(occ[j]!.slot.start);
      const b1 = parseMinutes(occ[j]!.slot.end);
      if (a0 < b1 && b0 < a1) {
        ids.add(occ[i]!.slot.id);
        ids.add(occ[j]!.slot.id);
      }
    }
  }
  return ids;
}

export function taskDisplayStatus(task: Task, today: string): TaskStatus | "overdue" {
  if (task.status === "done") return "done";
  if (task.due && task.due < today) return "overdue";
  return task.status;
}

export function achievements(state: State, sem: Semester, asOf: string): Achievement[] {
  const list: Achievement[] = [];
  const end = periodEnd(sem, asOf);
  for (const task of state.tasks) {
    if (task.weight !== "control" || task.status !== "done" || !task.doneDate) continue;
    if (task.doneDate < sem.start || task.doneDate > sem.end) continue;
    const subject = state.subjects.find((s) => s.id === task.subjectId);
    list.push({
      id: `c-${task.id}`,
      date: task.doneDate,
      title: `Контрольное сдано · ${subject?.name ?? "предмет"} · ${task.title}`,
      subjectId: task.subjectId,
    });
  }
  for (const subject of state.subjects) {
    if (!subject.goalClosedOn) continue;
    if (subject.goalClosedOn < sem.start || subject.goalClosedOn > sem.end) continue;
    list.push({
      id: `g-${subject.id}-${subject.goalClosedOn}`,
      date: subject.goalClosedOn,
      title: `Цель семестра закрыта · ${subject.name}`,
      subjectId: subject.id,
    });
  }
  let monday = mondayOf(sem.start);
  let guard = 0;
  while (monday <= end && guard < 80) {
    const sunday = addDays(monday, 6);
    if (sunday <= end && sunday <= asOf) {
      const from = monday < sem.start ? sem.start : monday;
      const to = sunday > sem.end ? sem.end : sunday;
      for (const subject of state.subjects) {
        if (subject.hidden) continue;
        const occ = occurrencesIn(state.slots, state.marks, subject.id, from, to, sunday, 24 * 60);
        if (!occ.length) continue;
        const misses = occ.filter((o) => o.kind === "miss").length;
        const plan = occ.reduce((s, o) => s + durationMin(o.slot.start, o.slot.end), 0);
        const fact = state.marks
          .filter(
            (m) =>
              m.subjectId === subject.id &&
              m.status === "done" &&
              m.date >= from &&
              m.date <= to,
          )
          .reduce((s, m) => s + m.minutes, 0);
        if (!plan) continue;
        const mismatch = (fact - plan) / plan;
        if (misses === 0 && mismatch >= -0.1 && mismatch <= 0.15) {
          list.push({
            id: `w-${subject.id}-${monday}`,
            date: sunday,
            title: `Неделя в коридоре · ${subject.name}`,
            subjectId: subject.id,
          });
        }
      }
    }
    monday = addDays(monday, 7);
    guard += 1;
  }
  return list.sort((a, b) => (a.date < b.date ? 1 : -1));
}

export function deepestDrawdown(
  state: State,
  sem: Semester,
  asOf: string,
): { subject: Subject; drop: number } | null {
  let best: { subject: Subject; drop: number } | null = null;
  for (const subject of state.subjects) {
    if (subject.hidden) continue;
    const drop = subjectMetrics(state, subject, sem, asOf).drawdown;
    if (drop === null || drop <= 0) continue;
    if (!best || drop > best.drop) best = { subject, drop };
  }
  return best;
}
