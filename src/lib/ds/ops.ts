import { durationMin, parseMinutes, uid } from "./dates";
import type { Capture, DrainKind, Mark, MarkDetail, MarkStatus, MomentKind, Slot, State, Subject, Task } from "./types";

function slotKey(mark: { id: string; date: string; slotId: string | null }): string {
  return mark.slotId ? `${mark.date}|${mark.slotId}` : mark.id;
}

export function clearMark(state: State, id: string): State {
  const existing = state.marks.find((m) => m.id === id);
  if (!existing) return state;
  const key = slotKey(existing);
  return {
    ...state,
    marks: state.marks.filter((m) => m.id !== id && slotKey(m) !== key),
    dropped: [...new Set([...(state.dropped ?? []), key])],
  };
}

export function upsertMark(state: State, mark: Mark): State {
  const idx = state.marks.findIndex((m) => m.id === mark.id);
  const marks = idx >= 0 ? state.marks.map((m) => (m.id === mark.id ? mark : m)) : [...state.marks, mark];
  let tasks = state.tasks;
  if (mark.status === "done" && mark.closedTaskIds.length) {
    tasks = tasks.map((t) =>
      mark.closedTaskIds.includes(t.id) && t.status !== "done"
        ? { ...t, status: "done", doneDate: mark.date }
        : t,
    );
  }
  return { ...state, marks, tasks, dropped: (state.dropped ?? []).filter((key) => key !== slotKey(mark)) };
}

export function toggleStatus(state: State, date: string, slot: Slot, status: MarkStatus): State {
  const existing = state.marks.find(
    (m) => m.date === date && (m.slotId === slot.id || (m.subjectId === slot.subjectId && m.start === slot.start)),
  );
  if (existing?.status === status) return clearMark(state, existing.id);
  return quickStatus(state, date, slot, status);
}

export function quickStatus(state: State, date: string, slot: Slot, status: MarkStatus): State {
  const existing = state.marks.find(
    (m) => m.date === date && (m.slotId === slot.id || (m.subjectId === slot.subjectId && m.start === slot.start)),
  );
  const mark: Mark = {
    id: existing?.id ?? uid(),
    date,
    subjectId: slot.subjectId,
    slotId: slot.id,
    start: slot.start,
    end: slot.end,
    minutes: durationMin(slot.start, slot.end),
    status,
    volume: existing?.volume ?? null,
    grade: status === "done" ? (existing?.grade ?? null) : null,
    note: existing?.note ?? "",
    closedTaskIds: existing?.closedTaskIds ?? [],
    detail: existing?.detail ?? emptyDetail(),
  };
  return upsertMark(state, mark);
}

export function blankMark(date: string, subjectId: string): Mark {
  return {
    id: uid(),
    date,
    subjectId,
    slotId: null,
    start: "",
    end: "",
    minutes: 0,
    status: "done",
    volume: null,
    grade: null,
    note: "",
    closedTaskIds: [],
    detail: emptyDetail(),
  };
}

export function blankSlot(subjectId: string, activeFrom: string): Slot {
  return {
    id: uid(),
    subjectId,
    day: 0,
    start: "07:00",
    end: "08:00",
    place: "",
    activeFrom,
    activeTo: null,
    capture: null,
  };
}

export function cleanStop(raw: string): string {
  const match = String(raw || "").trim().match(/^(\d{1,3}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return "";
  const min = Number(match[2]);
  const sec = match[3] == null ? null : Number(match[3]);
  if (min > 59 || (sec != null && sec > 59)) return "";
  const head = String(Number(match[1]));
  return sec == null ? `${head}:${match[2]}` : `${head}:${match[2]}:${match[3]}`;
}

export function emptyDetail(): MarkDetail {
  return {
    checks: [],
    thought: "",
    drains: [],
    lifted: "",
    tradeBasis: null,
    clubSign: "",
    clubUsd: "",
    workUsd: "",
    book: "",
    bookId: "",
    pages: null,
    stopAt: "",
    moments: [],
    sleptAt: "",
  };
}

export function detailSummary(mark: Mark): string {
  const d = mark.detail;
  if (!d) return mark.note;
  const bits: string[] = [];
  if (d.sleptAt) bits.push(`лёг ${d.sleptAt}`);
  if (d.book) bits.push(d.book);
  if (d.stopAt) bits.push(`стоп ${d.stopAt}`);
  if (d.pages != null) bits.push(`с. ${d.pages}`);
  if (d.moments.length) bits.push(d.moments.map((m) => m.text).filter(Boolean).join("; "));
  if (d.thought) bits.push(d.thought);
  if (d.lifted) bits.push(d.lifted);
  if (d.tradeBasis === true) bits.push("основа");
  if (d.tradeBasis === false) bits.push("основа нет");
  if (d.clubSign && d.clubUsd) bits.push(`клуб ${d.clubSign}${d.clubUsd}$`);
  if (d.workUsd) bits.push(`работа +${d.workUsd}`);
  if (d.drains.length) {
    bits.push(d.drains.map((x) => x.comment || drainLabel(x.kind)).join(", "));
  }
  if (d.checks.length) bits.push(d.checks.map(checkLabel).join(", "));
  if (mark.note) bits.push(mark.note);
  return bits.join(" · ");
}

function drainLabel(kind: DrainKind): string {
  if (kind === "habit") return "привычка";
  if (kind === "person") return "человек";
  if (kind === "mood") return "настрой";
  return "другое";
}

function checkLabel(id: string): string {
  const names: Record<string, string> = {
    run: "бег",
    bars: "турник",
    strike: "ударка",
    plank: "планка",
    mobility: "мобильность",
    push: "отжимания",
    face: "лицо",
    biceps: "бицепс",
    triceps: "трицепс",
    wings: "крылья",
    jump: "ноги",
    "side-arms": "руки боковые",
    "straight-legs": "ноги прямые",
    "straight-arms": "руки прямые",
    "side-legs": "ноги боковые",
    hip: "тазворот",
    spar: "спаринг",
    stretch: "растяжка",
    bmw: "BMW",
    cian: "дома в циане",
    shower: "душ",
    breakfast: "завтрак",
    packed: "сборы",
    dinner: "ужин",
    food: "еда",
    clothes: "вещи",
    place: "порядок",
    grateful: "благодарность",
    silence: "тишина",
    affirmation: "аффирмации",
    visual: "картинка",
    "frm-wake": "кадр · подъём",
    "frm-trade": "кадр · сессия",
    "frm-sport": "кадр · спорт",
    "frm-work": "кадр · работа",
    "frm-body": "кадр · тело",
    "frm-scribe": "кадр · запись",
    "frm-read": "кадр · чтение",
    "frm-loose": "кадр выходного",
    "frm-promo": "кадр · самореклама",
    rel: "выкат",
    "plat-tg": "Тг-канал",
    "plat-ig": "Instagram + Threads",
    "plat-yt": "YouTube",
    clean: "уборка",
    water: "полив",
    wash: "стирка",
    balcony: "балкон",
    hall: "зал",
    entry: "прихожка",
    room: "комната",
    bath: "ванная",
    kitchen: "кухня",
    balcony2: "балкон-2",
    tidy: "порядок",
    im: "IM",
  };
  return names[id] ?? id;
}

export function sleepLag(planned: string, actual: string): number | null {
  if (!planned || !actual) return null;
  return parseMinutes(actual) - parseMinutes(planned);
}

export const CAPTURES: Capture[] = ["body", "shower", "gather", "order", "scribing", "reading", "sleep"];

export const MOMENT_KINDS: MomentKind[] = ["quote", "paragraph", "thought", "idea", "instruction"];

export function blankTask(subjectId: string, due: string): Task {
  return {
    id: uid(),
    subjectId,
    title: "",
    due,
    weight: "normal",
    status: "todo",
    doneDate: null,
    aimId: null,
    fixes: [],
  };
}

export function blankSubject(): Subject {
  return {
    id: uid(),
    name: "",
    short: "",
    tone: 0,
    goal: "",
    weekHours: 0,
    weight: 1,
    unit: "единицы",
    countsAs: "",
    hidden: false,
    goalClosedOn: null,
  };
}
