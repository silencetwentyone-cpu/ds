import { academicTerm, addDays, eachDate, todayISO, uid, weekdayMon } from "./dates";
import { cleanStop, emptyDetail } from "./ops";
import type { Aim, Book, Capture, DrainKind, Mark, MarkDetail, MomentKind, Semester, Slot, State, Subject, Task, Tone, Weekday } from "./types";

export const STORAGE_KEY = "ds-cabinet-v4";
const LEGACY_KEY = "ds-cabinet-v3";

export const POINT_B =
  "730 дней: трейдер с железной психикой, тело бойца, 5–10k $ в день, Ташкент — Москва — Петербург, узб / рус / eng.";

const DEFAULTS: Array<Omit<Subject, "id" | "hidden" | "goalClosedOn" | "goal" | "weekHours">> = [
  { name: "Работа", short: "РАБ", tone: 2, weight: 2, unit: "блоки", countsAs: "Закрытый рабочий блок, не часы присутствия" },
  { name: "Спорт", short: "СПТ", tone: 0, weight: 2, unit: "тренировки", countsAs: "Тренировка" },
  { name: "Трейдинг", short: "ТРД", tone: 1, weight: 3, unit: "разборы", countsAs: "Разбор, а не время в терминале" },
  { name: "Книги", short: "КНГ", tone: 4, weight: 1, unit: "страницы", countsAs: "Страницы или законченная глава" },
  { name: "Языки", short: "ЯЗК", tone: 3, weight: 1, unit: "минуты", countsAs: "Минуты практики" },
];

export function defaultSubjects(): Subject[] {
  return DEFAULTS.map((row) => ({
    ...row,
    id: uid(),
    goal: "",
    weekHours: 0,
    hidden: false,
    goalClosedOn: null,
  }));
}

type Put = (subjectId: string, day: Weekday, start: string, end: string, place: string, capture?: Capture | null) => Slot;

function bodyPlace(day: Weekday): string {
  if (day === 6) return "Растяжка на всё время";
  if (day === 0 || day === 2 || day === 4) return "Отжимания, бицепс, трицепс, крылья, ноги";
  return "Отжимания, руки, ноги, спаринг";
}

function eveningSlots(put: Put, day: Weekday, body: string, shower: string, order: string, mind: string, reading: string, sleep: string): Slot[] {
  return [
    put(body, day, "19:30", "20:15", bodyPlace(day), "body"),
    put(shower, day, "20:20", "21:00", "душ, потом ужин", "shower"),
    put(order, day, "21:00", "21:20", "еда, вещи, порядок", "order"),
    put(mind, day, "21:20", "21:40", "мысль · энергия · основа · деньги", "scribing"),
    put(reading, day, "21:50", "22:00", "страницы и заметка", "reading"),
    put(sleep, day, "22:00", "22:10", "благодарность, принятие", "sleep"),
  ];
}

export function freshState(now = new Date()): State {
  const from = todayISO(now);
  const term = academicTerm(from);
  const end = term.end;
  const morning = uid();
  const trade = uid();
  const sport = uid();
  const gather = uid();
  const work = uid();
  const body = uid();
  const shower = uid();
  const order = uid();
  const mind = uid();
  const reading = uid();
  const sleep = uid();
  const lang = uid();
  const media = uid();
  const home = uid();
  const free = uid();

  const subject = (
    id: string,
    name: string,
    short: string,
    tone: Tone,
    weight: 1 | 2 | 3,
    unit: string,
    weekHours: number,
    countsAs: string,
    goal: string,
    hidden = false,
  ): Subject => ({
    id,
    name,
    short,
    tone,
    weight,
    unit,
    weekHours,
    countsAs,
    goal,
    hidden,
    goalClosedOn: null,
  });

  const put = (subjectId: string, day: Weekday, start: string, end: string, place: string, capture: Capture | null = null): Slot => ({
    id: uid(),
    subjectId,
    day,
    start,
    end,
    place,
    activeFrom: from,
    activeTo: null,
    capture,
  });

  const slots: Slot[] = [];
  for (const day of [0, 1, 2, 3, 4, 5, 6] as Weekday[]) {
    slots.push(
      put(morning, day, "05:00", "05:25", "Тишина, аффирмации, BMW и дома", "wake"),
      put(trade, day, "06:00", "08:00", "Нет ожиданий. Я всё равно это делаю"),
      put(sport, day, "05:25", "06:00", "Отжимания, планка, ударка, лицо, душ", "sport"),
    );
    if (day <= 4) {
      slots.push(
        put(gather, day, "08:00", "08:30", "Завтрак и сборы", "gather"),
        put(work, day, "10:00", "18:00", "агентство"),
      );
    } else {
      slots.push(put(media, day, "09:00", "11:00", "Контент и план недели из кадров", "media"));
      slots.push(day === 5
        ? put(home, day, "11:00", "13:00", "порядок-чистота", "house")
        : put(home, day, "11:00", "13:00", "IM", "im"));
      slots.push(put(free, day, "13:00", "18:00", "Свободное время. Дела ещё не заданы.", "free"));
    }
    slots.push(put(media, day, "18:00", "19:30", "Готовое на площадки.", "release"));
    slots.push(...eveningSlots(put, day, body, shower, order, mind, reading, sleep));
  }

  const tasks: Task[] = [];

  return {
    cabinetName: "ds",
    aim: POINT_B,
    setupStep: null,
    semesters: [{ id: uid(), name: term.name, start: term.start, end: term.end }],
    subjects: [
      subject(morning, "Wake up", "УТР", 0, 2, "блоки", 2, "Подъём закрыт, когда прожиты тишина, аффирмации, BMW и дома в циане.", "05:00. Благодарен и силён, пока все спят."),
      subject(trade, "Trading", "ТРД", 1, 3, "сессии", 14, "Сессия закрыта, когда два часа просижены без телефона. Основа пишется вечером.", "Ты сидишь два часа. Результата не ждёшь."),
      subject(sport, "Sport", "СПТ", 4, 2, "тренировки", 4, "5:25–6:00. Отжимания, планка, ударка, лицо, душ. Отдых между ними не отмечается.", "Ты тело, которое делает коротко и до конца."),
      subject(gather, "Сбор", "СБР", 0, 1, "блоки", 5, "8:00–8:30. Завтрак и сборы. Душ уже в спорте.", "Вышел из дома собранным."),
      subject(work, "Работа", "РАБ", 2, 2, "блоки", 40, "День агентства закрыт, и вечер не утащен.", "Ты закрыл дело и оставил вечер себе."),
      subject(body, "Тело", "ТЕЛ", 4, 2, "тренировки", 5, "Пн ср пт: сила. Вт чт сб: скорость. Вс: растяжка. Закрыто, когда сделаны все пункты дня.", "Тело бойца. 19:30, без вредных привычек."),
      subject(shower, "Shower", "ДУШ", 0, 1, "блоки", 5, "Душ сразу после тела. Ужин простой и до конца, без экрана.", "Чистое тело и нормальная еда. Не награда."),
      subject(order, "Time yourself", "ВРМ", 2, 1, "блоки", 2, "Еда на завтра, вещи на месте, порядок вокруг.", "Завтрашнее утро не собирается в 05:00."),
      subject(mind, "Scribing", "SCR", 3, 2, "разборы", 2, "Мысль дня, что слило, основа трейдинга, деньги.", "Факт записан. Действие важнее состояния."),
      subject(reading, "Reading", "ЧТН", 4, 1, "фиксации", 2, "Закрыто, когда выбрана книга и записана остановка.", "Ты читаешь то, что держит курс, и оставляешь одну фразу себе."),
      subject(sleep, "Slip", "СОН", 2, 2, "ночи", 0, "Кнопка «Лёг» ставит фактическое время.", "Благодарность и принятие. Отбой в 22:00."),
      subject(lang, "Языки", "ЯЗК", 3, 1, "минуты", 0, "На этапе 1 не в сетке.", "Заморожено. Eng после фундамента.", true),
      subject(media, "Медиа", "МЕД", 4, 2, "блоки", 4, "Выходные 9:00–11:00 закрыты, когда из кадров собран план на неделю.", "Кадры дня, план недели, выкат готового. Это не работа."),
      subject(home, "Дом", "ДОМ", 2, 1, "блоки", 4, "Суббота: порядок-чистота. Воскресенье: IM.", "Дом в порядке. Суббота и воскресенье."),
      subject(free, "Свободно", "СВБ", 3, 1, "блоки", 0, "Время ещё не занято. Не пропуск, если пусто.", "13:00–18:00 в выходные. Дела появятся позже."),
    ],
    slots,
    marks: [],
    aims: [],
    tasks,
    books: [],
    dropped: [],
    viewSemesterId: null,
  };
}

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function tone(v: unknown): Tone {
  return v === 0 || v === 1 || v === 2 || v === 3 || v === 4 ? v : 0;
}

export function sanitize(raw: unknown): State | null {
  if (!isObj(raw)) return null;
  if (!Array.isArray(raw.semesters) || !Array.isArray(raw.subjects)) return null;
  const semesters = raw.semesters.filter(isObj).map((s) => ({
    id: String(s.id || uid()),
    name: String(s.name || "Семестр"),
    start: String(s.start || ""),
    end: String(s.end || ""),
  })).filter((s) => s.start && s.end && s.end >= s.start) as Semester[];
  if (!semesters.length) return null;
  const subjects = raw.subjects.filter(isObj).map((s) => ({
    id: String(s.id || uid()),
    name: String(s.name || "Предмет"),
    short: String(s.short || "ПРД").slice(0, 4),
    tone: tone(s.tone),
    goal: String(s.goal || ""),
    weekHours: Number(s.weekHours) || 0,
    weight: s.weight === 2 || s.weight === 3 ? s.weight : 1,
    unit: String(s.unit || "единицы"),
    countsAs: String(s.countsAs || ""),
    hidden: Boolean(s.hidden),
    goalClosedOn: typeof s.goalClosedOn === "string" ? s.goalClosedOn : null,
  })) as Subject[];
  const slots = (Array.isArray(raw.slots) ? raw.slots : []).filter(isObj).map((s) => ({
    id: String(s.id || uid()),
    subjectId: String(s.subjectId || ""),
    day: Number(s.day) >= 0 && Number(s.day) <= 6 ? (Number(s.day) as Slot["day"]) : 0,
    start: String(s.start || "09:00"),
    end: String(s.end || "10:00"),
    place: String(s.place || ""),
    activeFrom: String(s.activeFrom || semesters[0]!.start),
    activeTo: typeof s.activeTo === "string" ? s.activeTo : null,
    capture: captureOf(s.capture),
  })) as Slot[];
  const marks = (Array.isArray(raw.marks) ? raw.marks : []).filter(isObj).map((m) => ({
    id: String(m.id || uid()),
    date: String(m.date || ""),
    subjectId: String(m.subjectId || ""),
    slotId: typeof m.slotId === "string" ? m.slotId : null,
    start: String(m.start || ""),
    end: String(m.end || ""),
    minutes: Number(m.minutes) || 0,
    status: m.status === "done" || m.status === "part" || m.status === "miss" || m.status === "excused" || m.status === "moved" ? m.status : "done",
    volume: m.volume == null || m.volume === "" ? null : Number(m.volume),
    grade: m.grade == null || m.grade === "" ? null : Number(m.grade),
    note: String(m.note || ""),
    closedTaskIds: Array.isArray(m.closedTaskIds) ? m.closedTaskIds.map(String) : [],
    detail: detailOf(m.detail),
  })).filter((m) => m.date && m.subjectId && m.status) as Mark[];
  const tasks = (Array.isArray(raw.tasks) ? raw.tasks : []).filter(isObj).map((t) => ({
    id: String(t.id || uid()),
    subjectId: String(t.subjectId || ""),
    title: String(t.title || ""),
    due: String(t.due || ""),
    weight: t.weight === "control" ? "control" : "normal",
    status: t.status === "doing" || t.status === "done" ? t.status : "todo",
    doneDate: typeof t.doneDate === "string" ? t.doneDate : null,
    aimId: typeof t.aimId === "string" ? t.aimId : null,
    fixes: Array.isArray(t.fixes) ? t.fixes.filter(isObj).map((f) => ({
      id: String(f.id || uid()),
      date: String(f.date || ""),
      time: /^\d{2}:\d{2}$/.test(String(f.time || "")) ? String(f.time) : "",
      note: String(f.note || "").slice(0, 200),
    })).filter((f) => f.date) : [],
  })).filter((t) => t.title && t.subjectId) as Task[];
  const aims = (Array.isArray(raw.aims) ? raw.aims : []).filter(isObj).map((a) => ({
    id: String(a.id || uid()),
    subjectId: String(a.subjectId || ""),
    kind: a.kind === "deadline" ? "deadline" as const : "small" as const,
    title: String(a.title || "").slice(0, 160),
    due: /^\d{4}-\d{2}-\d{2}$/.test(String(a.due || "")) ? String(a.due) : null,
    doneOn: /^\d{4}-\d{2}-\d{2}$/.test(String(a.doneOn || "")) ? String(a.doneOn) : null,
  })).filter((a) => a.title && a.subjectId) as Aim[];
  const books = booksOf(raw.books);
  const setup = raw.setupStep === 1 || raw.setupStep === 2 || raw.setupStep === 3 ? raw.setupStep : null;
  return {
    cabinetName: String(raw.cabinetName || "ds").slice(0, 40),
    aim: String(raw.aim || POINT_B).slice(0, 220),
    setupStep: setup,
    semesters,
    subjects,
    slots,
    marks,
    aims,
    tasks,
    books,
    dropped: Array.isArray(raw.dropped) ? [...new Set(raw.dropped.map(String))].slice(0, 500) : [],
    viewSemesterId: typeof raw.viewSemesterId === "string" ? raw.viewSemesterId : null,
  };
}

function booksOf(raw: unknown): Book[] {
  if (!Array.isArray(raw)) return [];
  const out: Book[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!isObj(item)) continue;
    const title = String(item.title || "").trim().slice(0, 120);
    const key = title.toLocaleLowerCase();
    if (!title || seen.has(key)) continue;
    seen.add(key);
    const notes = Array.isArray(item.notes) ? item.notes.filter(isObj).map((note) => ({
      kind: (note.kind === "quote" || note.kind === "paragraph" || note.kind === "thought" || note.kind === "idea" || note.kind === "instruction" ? note.kind : "thought") as MomentKind,
      text: String(note.text || "").slice(0, 500),
    })).filter((note) => note.text) : [];
    out.push({
      id: String(item.id || uid()),
      title,
      shelf: item.shelf === "read" ? "read" : "plan",
      readOn: /^\d{4}-\d{2}-\d{2}$/.test(String(item.readOn || "")) ? String(item.readOn) : null,
      notes,
    });
  }
  return out.slice(0, 200);
}

function captureOf(v: unknown): Capture | null {
  return v === "wake" || v === "sport" || v === "body" || v === "shower" || v === "gather" || v === "order" || v === "scribing" || v === "reading" || v === "sleep" || v === "media" || v === "house" || v === "im" || v === "free" || v === "release" ? v : null;
}

function detailOf(v: unknown): MarkDetail {
  const base = emptyDetail();
  if (!isObj(v)) return base;
  const drains = Array.isArray(v.drains) ? v.drains.filter(isObj).map((d) => ({
    kind: (d.kind === "habit" || d.kind === "person" || d.kind === "mood" || d.kind === "other" ? d.kind : "other") as DrainKind,
    comment: String(d.comment || "").slice(0, 160),
  })) : [];
  const moments = Array.isArray(v.moments) ? v.moments.filter(isObj).map((d) => ({
    kind: (d.kind === "quote" || d.kind === "paragraph" || d.kind === "thought" || d.kind === "idea" || d.kind === "instruction" ? d.kind : "thought") as MomentKind,
    text: String(d.text || "").slice(0, 500),
  })).filter((d) => d.text) : [];
  const sign = v.clubSign === "+" || v.clubSign === "-" ? v.clubSign : "";
  return {
    checks: Array.isArray(v.checks) ? v.checks.map(String).slice(0, 24) : [],
    thought: String(v.thought || "").slice(0, 400),
    drains,
    lifted: String(v.lifted || "").slice(0, 240),
    tradeBasis: v.tradeBasis === true ? true : v.tradeBasis === false ? false : null,
    clubSign: sign,
    clubUsd: String(v.clubUsd || "").slice(0, 16),
    workUsd: String(v.workUsd || "").slice(0, 16),
    book: String(v.book || "").slice(0, 120),
    bookId: String(v.bookId || "").slice(0, 80),
    pages: v.pages == null || v.pages === "" || !Number.isFinite(Number(v.pages)) ? null : Number(v.pages),
    stopAt: cleanStop(String(v.stopAt || "")),
    moments,
    sleptAt: /^\d{2}:\d{2}$/.test(String(v.sleptAt || "")) ? String(v.sleptAt) : "",
  };
}

export function alignRegime(state: State, now = new Date()): State {
  if (state.slots.some((s) => s.capture)) return state;
  const today = todayISO(now);
  const yesterday = addDays(today, -1);
  const subjects = state.subjects.map((s) => ({ ...s }));
  const touch = (names: string[], next: Omit<Subject, "id" | "goalClosedOn">): Subject => {
    const idx = subjects.findIndex((s) => names.includes(s.name));
    if (idx >= 0) {
      const prev = subjects[idx]!;
      const merged: Subject = { ...prev, ...next, id: prev.id, goalClosedOn: prev.goalClosedOn };
      subjects[idx] = merged;
      return merged;
    }
    const created: Subject = { ...next, id: uid(), goalClosedOn: null };
    subjects.push(created);
    return created;
  };
  touch(["Утро"], {
    name: "Утро", short: "УТР", tone: 0, weight: 2, unit: "блоки", weekHours: 14, hidden: false,
    countsAs: "Вода, тишина, мысль дня. Блок закрыт целиком.",
    goal: "05:00, пока город спит. Без этого дня нет.",
  });
  const work = touch(["Работа"], {
    name: "Работа", short: "РАБ", tone: 2, weight: 2, unit: "блоки", weekHours: 40, hidden: false,
    countsAs: "Закрытый рабочий блок с 10:00 до 18:00. Качество, энергия цела.",
    goal: "10:00–18:00 одним блоком. Дело сделано, день не сожран.",
  });
  const body = touch(["Тело"], {
    name: "Тело", short: "ТЕЛ", tone: 4, weight: 2, unit: "тренировки", weekHours: 5, hidden: false,
    countsAs: "Пн ср пт: сила. Вт чт сб: скорость. Вс: растяжка. Закрыто, когда сделаны все пункты дня.",
    goal: "Тело бойца. 19:30, без вредных привычек.",
  });
  const shower = touch(["Shower"], {
    name: "Shower", short: "ДУШ", tone: 0, weight: 1, unit: "блоки", weekHours: 5, hidden: false,
    countsAs: "Душ сразу после тела. Ужин простой и до конца, без экрана.",
    goal: "Чистое тело и нормальная еда. Не награда.",
  });
  const order = touch(["Time yourself"], {
    name: "Time yourself", short: "ВРМ", tone: 2, weight: 1, unit: "блоки", weekHours: 2, hidden: false,
    countsAs: "Еда на завтра, вещи на месте, порядок вокруг.",
    goal: "Завтрашнее утро не собирается в 05:00.",
  });
  const mind = touch(["Психология", "Scribing"], {
    name: "Scribing", short: "SCR", tone: 3, weight: 2, unit: "разборы", weekHours: 2, hidden: false,
    countsAs: "Мысль дня, что слило, основа трейдинга, деньги.",
    goal: "Факт записан. Действие важнее состояния.",
  });
  const reading = touch(["Reading", "Книги"], {
    name: "Reading", short: "ЧТН", tone: 4, weight: 1, unit: "страницы", weekHours: 2, hidden: false,
    countsAs: "Книга, число страниц и то, что хочешь оставить себе.",
    goal: "Читать то, что держит курс.",
  });
  const sleep = touch(["Сон", "Slip"], {
    name: "Slip", short: "СОН", tone: 2, weight: 2, unit: "ночи", weekHours: 0, hidden: false,
    countsAs: "Кнопка «Лёг» ставит фактическое время.",
    goal: "Благодарность и принятие. Отбой в 22:00.",
  });

  const slots = state.slots.map((slot) => {
    const sub = state.subjects.find((s) => s.id === slot.subjectId);
    const base = { ...slot, capture: slot.capture ?? null };
    if (!sub || (slot.activeTo && slot.activeTo < today)) return base;
    const splitWork = sub.name === "Работа" && !(slot.start === "10:00" && slot.end === "18:00");
    const evening = sub.name === "Тело" || sub.name === "Психология" || sub.name === "Сон";
    if (splitWork || evening) return { ...base, activeTo: yesterday };
    return base;
  });

  const put: Put = (subjectId, day, start, end, place, capture = null) => ({
    id: uid(),
    subjectId,
    day,
    start,
    end,
    place,
    capture,
    activeTo: null,
    activeFrom: today,
  });
  const hasOpen = (subjectId: string, day: Weekday, start: string, end: string) =>
    slots.some((s) => s.subjectId === subjectId && s.day === day && s.start === start && s.end === end && (!s.activeTo || s.activeTo >= today));

  for (const day of [0, 1, 2, 3, 4] as Weekday[]) {
    if (!hasOpen(work.id, day, "10:00", "18:00")) slots.push(put(work.id, day, "10:00", "18:00", "агентство"));
  }
  for (const day of [0, 1, 2, 3, 4, 5, 6] as Weekday[]) {
    for (const slot of eveningSlots(put, day, body.id, shower.id, order.id, mind.id, reading.id, sleep.id)) {
      if (!hasOpen(slot.subjectId, slot.day, slot.start, slot.end)) slots.push(slot);
    }
  }
  return { ...state, subjects, slots };
}

export function alignDawn(state: State, now = new Date()): State {
  const today = todayISO(now);
  const yesterday = addDays(today, -1);
  const subjects = state.subjects.map((s) => ({ ...s }));
  const touch = (names: string[], next: Omit<Subject, "id" | "goalClosedOn">): Subject => {
    const idx = subjects.findIndex((s) => names.includes(s.name));
    if (idx >= 0) {
      const prev = subjects[idx]!;
      subjects[idx] = { ...prev, ...next, id: prev.id, goalClosedOn: prev.goalClosedOn };
      return subjects[idx]!;
    }
    const created: Subject = { ...next, id: uid(), goalClosedOn: null };
    subjects.push(created);
    return created;
  };
  const wake = touch(["Утро", "Wake up"], {
    name: "Wake up", short: "УТР", tone: 0, weight: 2, unit: "блоки", weekHours: 2, hidden: false,
    countsAs: "Подъём закрыт, когда прожиты тишина, аффирмации, BMW и дома в циане.",
    goal: "05:00. Благодарен и силён, пока все спят.",
  });
  const trade = touch(["Трейдинг", "Trading"], {
    name: "Trading", short: "ТРД", tone: 1, weight: 3, unit: "сессии", weekHours: 14, hidden: false,
    countsAs: "Два часа глубокой работы. Без телефона. Якорь до старта.",
    goal: "Нет ожиданий. Я всё равно это делаю.",
  });
  const sport = touch(["Sport", "Спорт"], {
    name: "Sport", short: "СПТ", tone: 4, weight: 2, unit: "тренировки", weekHours: 4, hidden: false,
    countsAs: "5:25–6:00. Отжимания, планка, ударка, лицо, душ. Отдых между ними не отмечается.",
    goal: "Утро тела. Детали позже.",
  });
  const gather = touch(["Сбор"], {
    name: "Сбор", short: "СБР", tone: 0, weight: 1, unit: "блоки", weekHours: 5, hidden: false,
    countsAs: "8:00–8:30. Завтрак и сборы. Душ уже в спорте.",
    goal: "Вышел из дома собранным.",
  });
  const slots = state.slots.map((slot) => {
    if (slot.activeTo && slot.activeTo < today) return slot;
    const dropWake = slot.subjectId === wake.id && !(slot.start === "05:00" && slot.end === "05:25");
    const dropTrade = slot.subjectId === trade.id && !(slot.start === "06:00" && slot.end === "08:00");
    const dropSport = slot.subjectId === sport.id && !(slot.start === "05:25" && slot.end === "06:00");
    const dropGather = slot.subjectId === gather.id && !(slot.start === "08:00" && slot.end === "08:30");
    if (dropWake || dropTrade || dropSport || dropGather) return { ...slot, activeTo: yesterday };
    return slot;
  });
  const put: Put = (subjectId, day, start, end, place, capture = null) => ({
    id: uid(),
    subjectId,
    day,
    start,
    end,
    place,
    capture,
    activeTo: null,
    activeFrom: today,
  });
  const hasOpen = (subjectId: string, day: Weekday, start: string, end: string) =>
    slots.some((s) => s.subjectId === subjectId && s.day === day && s.start === start && s.end === end && (!s.activeTo || s.activeTo >= today));
  const chain: Array<[string, string, string, string, Capture | null]> = [
    [wake.id, "05:00", "05:25", "Тишина, аффирмации, BMW и дома", "wake"],
    [trade.id, "06:00", "08:00", "Нет ожиданий. Я всё равно это делаю", null],
    [sport.id, "05:25", "06:00", "Отжимания, планка, ударка, лицо, душ", "sport"],
    [gather.id, "08:00", "08:30", "Завтрак и сборы", "gather"],
  ];
  for (const day of [0, 1, 2, 3, 4, 5, 6] as Weekday[]) {
    for (const [subjectId, start, end, place, capture] of chain) {
      if (subjectId === gather.id && day >= 5) continue;
      if (!hasOpen(subjectId, day, start, end)) slots.push(put(subjectId, day, start, end, place, capture));
    }
  }
  return { ...state, subjects, slots };
}

export function alignMorning(state: State, now = new Date()): State {
  const today = todayISO(now);
  const yesterday = addDays(today, -1);
  const subjects = state.subjects.map((s) => ({ ...s }));
  const touch = (names: string[], next: Omit<Subject, "id" | "goalClosedOn">): Subject => {
    const idx = subjects.findIndex((s) => names.includes(s.name));
    if (idx >= 0) {
      const prev = subjects[idx]!;
      subjects[idx] = { ...prev, ...next, id: prev.id, goalClosedOn: prev.goalClosedOn };
      return subjects[idx]!;
    }
    const created: Subject = { ...next, id: uid(), goalClosedOn: null };
    subjects.push(created);
    return created;
  };
  touch(["Shower"], {
    name: "Shower", short: "ДУШ", tone: 0, weight: 1, unit: "блоки", weekHours: 5, hidden: false,
    countsAs: "Вечером душ и ужин без экрана.",
    goal: "Чистое тело и нормальная еда. Не награда.",
  });
  const gather = touch(["Сбор"], {
    name: "Сбор", short: "СБР", tone: 0, weight: 1, unit: "блоки", weekHours: 5, hidden: false,
    countsAs: "8:00–8:30. Завтрак и сборы. Душ уже в спорте.",
    goal: "Вышел из дома собранным.",
  });
  const nameOf = (id: string) => subjects.find((s) => s.id === id)?.name;
  const slots = state.slots.map((slot) => {
    if (slot.activeTo && slot.activeTo < today) return slot;
    const name = nameOf(slot.subjectId);
    if (name === "Shower" && slot.start === "07:50") return { ...slot, activeTo: yesterday };
    if (name === "Сбор" && !(slot.start === "08:00" && slot.end === "08:30")) return { ...slot, activeTo: yesterday };
    if (name === "Сбор") return { ...slot, place: "Завтрак и сборы", capture: "gather" as const };
    return slot;
  });
  const hasOpen = (day: Weekday) =>
    slots.some((s) => s.subjectId === gather.id && s.day === day && s.start === "08:00" && s.end === "08:30" && (!s.activeTo || s.activeTo >= today));
  for (const day of [0, 1, 2, 3, 4] as Weekday[]) {
    if (hasOpen(day)) continue;
    slots.push({
      id: uid(),
      subjectId: gather.id,
      day,
      start: "08:00",
      end: "08:30",
      place: "Завтрак и сборы",
      capture: "gather",
      activeTo: null,
      activeFrom: today,
    });
  }
  return { ...state, subjects, slots };
}

function surfacePassed(state: State, now = new Date()): State {
  const today = todayISO(now);
  const limit = addDays(today, 7);
  const day = weekdayMon(today);
  let changed = false;
  const slots = state.slots.map((slot) => {
    if (slot.day !== day || slot.activeFrom <= today || slot.activeFrom > limit) return slot;
    if (slot.activeTo && slot.activeTo < today) return slot;
    changed = true;
    return { ...slot, activeFrom: today };
  });
  return changed ? { ...state, slots } : state;
}

export function mergeBooks(primary: State, secondary: State): State {
  const subjects = mergeById(primary.subjects, secondary.subjects);
  const subjectIds = new Set(subjects.map((s) => s.id));
  const slots = mergeById(primary.slots, secondary.slots).filter((s) => subjectIds.has(s.subjectId));
  const dropped = new Set([...(secondary.dropped ?? []), ...(primary.dropped ?? [])]);
  for (const mark of primary.marks) dropped.delete(markKey(mark));
  const marks = mergeMarks(primary.marks, secondary.marks).filter((m) => subjectIds.has(m.subjectId) && !dropped.has(markKey(m)));
  const aims = mergeById(primary.aims ?? [], secondary.aims ?? []).filter((a) => subjectIds.has(a.subjectId));
  const books = mergeById(primary.books ?? [], secondary.books ?? []);
  const tasks = mergeTasks(primary.tasks, secondary.tasks).filter((t) => subjectIds.has(t.subjectId));
  const semesters = mergeById(primary.semesters, secondary.semesters);
  const viewOk = primary.viewSemesterId && semesters.some((s) => s.id === primary.viewSemesterId);
  return {
    cabinetName: primary.cabinetName || secondary.cabinetName,
    aim: primary.aim || secondary.aim,
    setupStep: primary.setupStep,
    semesters,
    subjects,
    slots,
    marks,
    aims,
    tasks,
    books,
    dropped: [...dropped],
    viewSemesterId: viewOk ? primary.viewSemesterId : secondary.viewSemesterId,
  };
}

function mergeById<T extends { id: string }>(primary: T[], secondary: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of secondary) map.set(item.id, item);
  for (const item of primary) map.set(item.id, item);
  return [...map.values()];
}

function markKey(mark: { id: string; date: string; slotId: string | null }): string {
  return mark.slotId ? `${mark.date}|${mark.slotId}` : mark.id;
}

function mergeMarks(primary: State["marks"], secondary: State["marks"]): State["marks"] {
  const map = new Map<string, State["marks"][number]>();
  for (const mark of secondary) map.set(markKey(mark), mark);
  for (const mark of primary) map.set(markKey(mark), mark);
  return [...map.values()];
}

function mergeTasks(primary: Task[], secondary: Task[]): Task[] {
  const map = new Map<string, Task>();
  for (const task of secondary) map.set(task.id, task);
  for (const task of primary) map.set(task.id, task);
  return [...map.values()];
}

const MARKS_KEY = "ds-marks-v1";

function readMarkLog(): Mark[] {
  try {
    const raw = localStorage.getItem(MARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((mark) => mark && typeof mark.date === "string" && typeof mark.subjectId === "string" && mark.status) as Mark[];
  } catch {
    return [];
  }
}

export function rememberMarks(marks: Mark[], dropped: string[] = []) {
  try {
    const gone = new Set(dropped);
    const map = new Map<string, Mark>();
    for (const mark of readMarkLog()) {
      const key = markKey(mark);
      if (!gone.has(key)) map.set(key, mark);
    }
    for (const mark of marks) map.set(markKey(mark), mark);
    localStorage.setItem(MARKS_KEY, JSON.stringify([...map.values()]));
  } catch {
    /* the book still holds this copy */
  }
}

export function overlayMarks(state: State): State {
  const extra = readMarkLog();
  const gone = new Set(state.dropped ?? []);
  const subjects = new Set(state.subjects.map((s) => s.id));
  const marks = mergeMarks(extra, state.marks).filter((m) => subjects.has(m.subjectId) && !gone.has(markKey(m)));
  if (!extra.length && !gone.size) return state;
  return { ...state, marks };
}

const VOICE: Record<string, { goal: string; countsAs: string }> = {
  Trading: { goal: "Ты сидишь два часа. Результата не ждёшь.", countsAs: "Сессия закрыта, когда два часа просижены без телефона. Основа пишется вечером." },
  Трейдинг: { goal: "Ты сидишь два часа. Результата не ждёшь.", countsAs: "Сессия закрыта, когда два часа просижены без телефона. Основа пишется вечером." },
  Sport: { goal: "Ты тело, которое делает коротко и до конца.", countsAs: "5:25–6:00. Отжимания, планка, ударка, лицо, душ. Отдых между ними не отмечается." },
  Спорт: { goal: "Ты тело, которое делает коротко и до конца.", countsAs: "5:25–6:00. Отжимания, планка, ударка, лицо, душ. Отдых между ними не отмечается." },
  Работа: { goal: "Ты закрыл дело агентства и оставил вечер себе.", countsAs: "День агентства закрыт, и вечер не утащен." },
  Reading: { goal: "Ты читаешь то, что держит курс, и оставляешь одну фразу себе.", countsAs: "Закрыто, когда выбрана книга и записана остановка." },
  Книги: { goal: "Ты читаешь то, что держит курс, и оставляешь одну фразу себе.", countsAs: "Закрыто, когда выбрана книга и записана остановка." },
  Медиа: { goal: "Кадры дня, план недели, выкат готового. Это не работа.", countsAs: "Выходные 9:00–11:00 закрыты, когда из кадров собран план на неделю." },
};

const SEEDS = new Set([
  "Недельный разбор: что сработало, где просадка, что усилить",
  "21 день: ни одного второго пропуска подряд",
  "60 дней этапа: новых дел не добавлять",
]);

export function alignVoice(state: State, now = new Date()): State {
  const today = todayISO(now);
  const yesterday = addDays(today, -1);
  const subjects = state.subjects.map((subject) => {
    const voice = VOICE[subject.name];
    if (subject.name === "Медиа") {
      return { ...subject, ...(voice ?? {}), hidden: false, weekHours: 4, weight: 2 as const, unit: "блоки" };
    }
    if (subject.name === "Reading" || subject.name === "Книги") {
      return { ...subject, ...(voice ?? {}), unit: "фиксации" };
    }
    return voice ? { ...subject, ...voice } : subject;
  });
  let media = subjects.find((subject) => subject.name === "Медиа");
  if (!media) {
    media = {
      id: uid(),
      name: "Медиа",
      short: "МЕД",
      tone: 4,
      weight: 2,
      unit: "блоки",
      weekHours: 4,
      hidden: false,
      goalClosedOn: null,
      ...VOICE.Медиа,
    };
    subjects.push(media);
  }
  const readingIds = new Set(subjects.filter((subject) => subject.name === "Reading" || subject.name === "Книги").map((subject) => subject.id));
  const workIds = new Set(subjects.filter((subject) => subject.name === "Работа").map((subject) => subject.id));
  const slots = state.slots.map((slot) => {
    if (workIds.has(slot.subjectId) && slot.capture === "media") {
      return { ...slot, capture: null, place: "агентство" };
    }
    if (readingIds.has(slot.subjectId) && slot.start === "21:40" && slot.end === "22:00" && (!slot.activeTo || slot.activeTo >= today)) {
      return { ...slot, activeTo: yesterday };
    }
    return slot;
  });
  const put = (subjectId: string, day: Weekday, start: string, end: string, place: string, capture: Capture): Slot => ({
    id: uid(),
    subjectId,
    day,
    start,
    end,
    place,
    capture,
    activeTo: null,
    activeFrom: today,
  });
  const hasOpen = (subjectId: string, day: Weekday, start: string, end: string) =>
    slots.some((slot) => slot.subjectId === subjectId && slot.day === day && slot.start === start && slot.end === end && (!slot.activeTo || slot.activeTo >= today));
  for (const day of [0, 1, 2, 3, 4, 5, 6] as Weekday[]) {
    for (const readingId of readingIds) {
      if (!hasOpen(readingId, day, "21:50", "22:00")) slots.push(put(readingId, day, "21:50", "22:00", "страницы и заметка", "reading"));
    }
  }
  const tasks = state.tasks.filter((task) => !SEEDS.has(task.title) || task.status === "done" || task.fixes.length > 0);
  return { ...state, subjects, slots, tasks };
}

export function alignWeek(state: State, now = new Date()): State {
  const today = todayISO(now);
  const yesterday = addDays(today, -1);
  const subjects = state.subjects.map((s) => ({ ...s }));
  const touch = (names: string[], next: Omit<Subject, "id" | "goalClosedOn">): Subject => {
    const idx = subjects.findIndex((s) => names.includes(s.name));
    if (idx >= 0) {
      const prev = subjects[idx]!;
      subjects[idx] = { ...prev, ...next, id: prev.id, goalClosedOn: prev.goalClosedOn };
      return subjects[idx]!;
    }
    const created: Subject = { ...next, id: uid(), goalClosedOn: null };
    subjects.push(created);
    return created;
  };
  const media = touch(["Медиа"], {
    name: "Медиа", short: "МЕД", tone: 4, weight: 2, unit: "блоки", weekHours: 4, hidden: false,
    countsAs: "Выходные 9:00–11:00 закрыты, когда из кадров собран план на неделю.",
    goal: "Кадры дня, план недели, выкат готового. Это не работа.",
  });
  const home = touch(["Дом"], {
    name: "Дом", short: "ДОМ", tone: 2, weight: 1, unit: "блоки", weekHours: 4, hidden: false,
    countsAs: "Суббота: порядок-чистота. Воскресенье: IM.",
    goal: "Дом в порядке. Суббота и воскресенье.",
  });
  const free = touch(["Свободно"], {
    name: "Свободно", short: "СВБ", tone: 3, weight: 1, unit: "блоки", weekHours: 0, hidden: false,
    countsAs: "Время ещё не занято. Не пропуск, если пусто.",
    goal: "13:00–18:00 в выходные. Дела появятся позже.",
  });
  const nameOf = (id: string) => subjects.find((s) => s.id === id)?.name;
  const slots = state.slots.map((slot) => {
    if (slot.activeTo && slot.activeTo < today) return slot;
    const name = nameOf(slot.subjectId);
    const oldTrace = name === "Медиа" && slot.start === "21:40";
    const weekendGather = name === "Сбор" && (slot.day === 5 || slot.day === 6);
    const weekendWork = name === "Работа" && (slot.day === 5 || slot.day === 6);
    const longFree = name === "Свободно" && slot.start === "13:00" && slot.end === "19:00";
    if (oldTrace || weekendGather || weekendWork) return { ...slot, activeTo: yesterday };
    if (longFree && (!slot.activeTo || slot.activeTo >= today)) return { ...slot, end: "18:00" };
    return slot;
  });
  const open = (subjectId: string, day: Weekday, start: string, end: string) =>
    slots.some((s) => s.subjectId === subjectId && s.day === day && s.start === start && s.end === end && (!s.activeTo || s.activeTo >= today));
  const add = (subjectId: string, day: Weekday, start: string, end: string, place: string, capture: Capture) => {
    if (open(subjectId, day, start, end)) return;
    slots.push({
      id: uid(),
      subjectId,
      day,
      start,
      end,
      place,
      capture,
      activeTo: null,
      activeFrom: today,
    });
  };
  for (const day of [5, 6] as Weekday[]) {
    add(media.id, day, "09:00", "11:00", "Контент и план недели из кадров", "media");
    add(free.id, day, "13:00", "18:00", "Свободное время. Дела ещё не заданы.", "free");
  }
  for (const day of [0, 1, 2, 3, 4, 5, 6] as Weekday[]) {
    add(media.id, day, "18:00", "19:30", "Готовое на площадки.", "release");
  }
  add(home.id, 5, "11:00", "13:00", "порядок-чистота", "house");
  add(home.id, 6, "11:00", "13:00", "IM", "im");
  const named = slots.map((slot) => {
    if (slot.capture === "house" && slot.start === "11:00") return { ...slot, place: "порядок-чистота" };
    if (slot.capture === "im" && slot.start === "11:00") return { ...slot, place: "IM" };
    return slot;
  });
  return { ...state, subjects, slots: named };
}

export function alignAcademic(state: State, now = new Date()): State {
  const today = todayISO(now);
  const term = academicTerm(today);
  const semesters = state.semesters.map((item) => ({ ...item }));
  const only = semesters.length === 1 ? semesters[0] : undefined;
  const span = only ? eachDate(only.start, only.end).length : 0;
  const stub = !!only && (span > 0 && span <= 100 || /этап|фундамент/i.test(only.name));
  if (stub && only) {
    semesters[0] = { ...only, name: term.name, start: term.start, end: term.end };
    return { ...state, semesters };
  }
  const live = semesters.some((item) => today >= item.start && today <= item.end);
  const same = semesters.some((item) => item.start === term.start && item.end === term.end);
  if (!live && !same) semesters.push({ id: uid(), name: term.name, start: term.start, end: term.end });
  return semesters.length === state.semesters.length && !stub ? state : { ...state, semesters, viewSemesterId: live ? state.viewSemesterId : null };
}

function alignShelf(state: State): State {
  const books = [...(state.books ?? [])];
  const known = new Set(books.map((book) => book.title.trim().toLocaleLowerCase()));
  let added = false;
  for (const mark of state.marks) {
    const title = mark.detail?.book?.trim();
    if (!title) continue;
    const key = title.toLocaleLowerCase();
    if (known.has(key)) continue;
    known.add(key);
    books.push({ id: uid(), title: title.slice(0, 120), shelf: "plan", readOn: null, notes: [] });
    added = true;
  }
  return added || !state.books ? { ...state, books } : state;
}

export function loadState(): { state: State; persistent: boolean; corrupt: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_KEY);
    if (!raw) return { state: freshState(), persistent: true, corrupt: false };
    const parsed = sanitize(JSON.parse(raw));
    if (!parsed) return { state: freshState(), persistent: true, corrupt: true };
    const state = overlayMarks(surfacePassed(alignShelf(alignWeek(alignMorning(alignAcademic(alignVoice(alignDawn(alignRegime(parsed)))))))));
    if (state !== parsed || !localStorage.getItem(STORAGE_KEY)) saveState(state);
    return { state, persistent: true, corrupt: false };
  } catch {
    return { state: freshState(), persistent: false, corrupt: false };
  }
}

const STAMP_KEY = "ds-cabinet-stamp";

export function readStamp(): number {
  try {
    const n = Number(localStorage.getItem(STAMP_KEY));
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

export function saveState(state: State, stamp = Date.now(), remember = false): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    localStorage.setItem(STAMP_KEY, String(stamp));
    if (remember) rememberMarks(state.marks, state.dropped ?? []);
    return true;
  } catch {
    if (remember) rememberMarks(state.marks, state.dropped ?? []);
    return false;
  }
}

function openBook(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open("ds-cabinet", 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains("book")) req.result.createObjectStore("book");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

export function writeDisk(state: State, stamp: number): void {
  const body = JSON.stringify(state);
  void openBook().then((db) => {
    if (!db) return;
    const tx = db.transaction("book", "readwrite");
    tx.objectStore("book").put({ body, stamp }, "current");
  });
}

export function readDisk(): Promise<{ state: State; stamp: number } | null> {
  return openBook().then(
    (db) =>
      new Promise((resolve) => {
        if (!db) return resolve(null);
        const req = db.transaction("book", "readonly").objectStore("book").get("current");
        req.onsuccess = () => {
          const row = req.result as { body?: string; stamp?: number } | undefined;
          if (!row?.body) return resolve(null);
          try {
            const parsed = sanitize(JSON.parse(row.body));
            resolve(parsed ? { state: parsed, stamp: Number(row.stamp) || 0 } : null);
          } catch {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      }),
  );
}

export function mergeState(base: State, incoming: State): State {
  const add = <T extends { id: string }>(a: T[], b: T[]) => {
    const ids = new Set(a.map((x) => x.id));
    return [...a, ...b.filter((x) => !ids.has(x.id))];
  };
  return {
    ...base,
    semesters: add(base.semesters, incoming.semesters),
    subjects: add(base.subjects, incoming.subjects),
    slots: add(base.slots, incoming.slots),
    marks: add(base.marks, incoming.marks),
    tasks: add(base.tasks, incoming.tasks),
    books: add(base.books ?? [], incoming.books ?? []),
  };
}
