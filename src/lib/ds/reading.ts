import { disciplinePace, overview, spanBounds, subjectMetrics, visibleDay, type Span } from "./calc";
import { formatPct, parseMinutes } from "./dates";
import { detailSummary } from "./ops";
import type { Semester, State, Subject } from "./types";

const ORDER = [
  "Wake up",
  "Утро",
  "Trading",
  "Трейдинг",
  "Sport",
  "Спорт",
  "Сбор",
  "Работа",
  "Медиа",
  "Дом",
  "Свободно",
  "Тело",
  "Shower",
  "Time yourself",
  "Scribing",
  "Психология",
  "Reading",
  "Книги",
  "Slip",
  "Сон",
];

export type MatterTone = "held" | "slip" | "quiet";

export type MatterRead = {
  id: string;
  name: string;
  line: string;
  grade: string;
  done: number;
  total: number;
  last: string;
  tone: MatterTone;
};

export type ProjectRead = {
  will: string;
  lines: string[];
  matters: MatterRead[];
  held: string[];
  slip: string[];
};

function windowStart(span: Span, today: string): string {
  return spanBounds(span, today).start;
}

function rank(name: string): number {
  const at = ORDER.indexOf(name);
  return at === -1 ? ORDER.length : at;
}

function matterLine(subject: Subject, done: number, total: number, declared: boolean, streak: number, readBooks = 0): string {
  if (subject.name === "Свободно") return "Пустое не пропуск.";
  if (subject.name === "Reading" || subject.name === "Книги") {
    if (total > 0) return `${done} из ${total}. Прочитано ${readBooks}.`;
    return readBooks ? `Прочитано ${readBooks}.` : "Полка ещё пуста.";
  }
  if (!declared) return "В зачёте ещё не живёт.";
  if (total > 0 && done === total) return "Окно закрыто.";
  if (total > 0) return `${done} из ${total}.`;
  if (streak >= 3) return `Серия ${streak}. В окне ещё нечем закрыть.`;
  return "В окне ещё нечем закрыть.";
}

function willLine(state: State, today: string, nowMin: number): string {
  const rows = visibleDay(state, today, today, nowMin).filter((item) => item.slot.capture !== "free");
  const live = rows.find((item) => parseMinutes(item.slot.end) > nowMin);
  if (!live) return "День прожит. Нового не добавляй.";
  const subject = state.subjects.find((item) => item.id === live.slot.subjectId);
  const title = live.slot.capture === "release" ? "Выкат" : subject?.name ?? "пара";
  return `Сейчас ${title}, ${live.slot.start}–${live.slot.end}. Закрой эту пару. Нового не добавляй.`;
}

export function readProject(state: State, sem: Semester, today: string, span: Span, nowMin: number): ProjectRead {
  const view = overview(state, sem, today, span, nowMin);
  const asOf = today > sem.end ? sem.end : today;
  const matters = state.subjects
    .filter((subject) => !subject.hidden)
    .map((subject) => {
      const metrics = subjectMetrics(state, subject, sem, asOf, nowMin);
      const pace = disciplinePace(state, subject.id, sem, today, span, nowMin);
      const lastMark = state.marks
        .filter((mark) => mark.subjectId === subject.id && mark.date <= today)
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))[0];
      const last = lastMark ? detailSummary(lastMark).trim() : "";
      const readBooks = state.books.filter((book) => book.shelf === "read").length;
      const tone: MatterTone =
        metrics.declared && metrics.attendance !== null && metrics.attendance < 0.75
          ? "slip"
          : metrics.declared && metrics.attendance !== null && metrics.attendance >= 0.9 && metrics.misses === 0
            ? "held"
            : "quiet";
      return {
        id: subject.id,
        name: subject.name,
        line: matterLine(subject, pace.done, pace.total, metrics.declared, metrics.streak, subject.name === "Reading" || subject.name === "Книги" ? readBooks : 0),
        grade: metrics.declared && metrics.gradeRounded !== null ? String(metrics.gradeRounded) : "—",
        done: pace.done,
        total: pace.total,
        last,
        tone,
      };
    })
    .sort((a, b) => rank(a.name) - rank(b.name));

  const held = matters.filter((item) => item.tone === "held").map((item) => item.name);
  const slip = matters.filter((item) => item.tone === "slip").map((item) => item.name);
  const frames = state.marks.filter((mark) => mark.date >= windowStart(span, today) && mark.date <= asOf && mark.detail.checks.some((id) => id.startsWith("frm-"))).length;
  const lines: string[] = [];
  if (!view.slots) {
    lines.push("В этом окне ещё нет пар, которые уже можно закрыть. Из пустоты движение не рисуется.");
  } else if (view.done === view.slots) {
    lines.push(`Окно закрыто: ${view.done} из ${view.slots}. Нового не добавляй.`);
  } else if (view.missed > 0) {
    lines.push(`Окно: ${view.done} из ${view.slots}, ${formatPct(view.attendance)}. Пропусков ${view.missed}.`);
  } else {
    lines.push(`Окно: ${view.done} из ${view.slots}. Движение есть. Нового не добавляй.`);
  }
  if (slip.length) lines.push(`Едет: ${slip.slice(0, 3).join(", ")}.`);
  else if (held.length) lines.push(`Держится: ${held.slice(0, 4).join(", ")}.`);
  if (view.sleep.nights > 0 && view.sleep.late > view.sleep.onTime) {
    lines.push("Отбой чаще позже 22:00. После 23:30 утро само короче.");
  } else if (view.basisNo > view.basisYes && view.basisNo > 0) {
    lines.push("Основа сессии чаще не записана, чем записана.");
  } else if (frames > 0) {
    lines.push(`Кадров ${frames}. План выходных собирается из них. Это не работа.`);
  }
  return { will: willLine(state, today, nowMin), lines, matters, held, slip };
}
