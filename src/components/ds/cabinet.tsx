import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  achievements,
  conflictsOn,
  currentSemester,
  daySlots,
  disciplinePace,
  isArchive,
  lifeByWeek,
  lifeGrade,
  overview,
  spanBounds,
  subjectMetrics,
  taskDisplayStatus,
  visibleDay,
  type Occurrence,
  type Overview,
  type Span,
} from "@/lib/ds/calc";
import {
  WEEKDAYS,
  addDays,
  academicTerm,
  durationMin,
  eachDate,
  formatDay,
  formatDayLong,
  formatExact,
  formatHours,
  formatPct,
  formatShort,
  mondayOf,
  nextAcademic,
  nowMinutes,
  parseMinutes,
  todayISO,
  uid,
  weekdayMon,
} from "@/lib/ds/dates";
import { MORNING_AFFIRMATIONS, MORNING_CONTRACT } from "@/lib/ds/affirmations";
import { readProject } from "@/lib/ds/reading";
import { readDeeper } from "@/lib/ds/voice";
import { blankMark, blankSlot, blankSubject, blankTask, cleanStop, clearMark, detailSummary, emptyDetail, quickStatus, sleepLag, toggleStatus, upsertMark } from "@/lib/ds/ops";
import { STORAGE_KEY, loadState, mergeBooks, mergeState, overlayMarks, readDisk, readStamp, sanitize, saveState, freshState, writeDisk } from "@/lib/ds/storage";
import type { Aim, Book, Capture, DrainKind, Mark, MarkDetail, MarkStatus, MomentKind, Semester, Slot, State, Subject, TabId, Task, Tone } from "@/lib/ds/types";
import { Btn, Card, Field, Foot, Sheet, Wordmark, control, toneClass } from "./ui";

type Store = {
  state: State;
  persistent: boolean;
  corrupt: boolean;
  commit: (fn: (s: State) => State) => void;
};

const TABS: { id: TabId; label: string }[] = [
  { id: "home", label: "Кабинет" },
  { id: "today", label: "Сегодня" },
  { id: "subjects", label: "Предметы" },
  { id: "diary", label: "Дневник" },
  { id: "book", label: "Зачётка" },
  { id: "tasks", label: "Задания" },
  { id: "term", label: "Семестр" },
];

const KIND_LABEL: Record<Occurrence["kind"], string> = {
  done: "сделано",
  part: "часть",
  miss: "пропуск",
  excused: "уважительно",
  moved: "перенос",
  upcoming: "впереди",
  blank: "не отмечено",
};

const LETTER: Record<Occurrence["kind"], string> = {
  done: "з",
  part: "ч",
  miss: "н",
  excused: "у",
  moved: "п",
  upcoming: "·",
  blank: "·",
};

export function Cabinet() {
  return <CabinetApp />;
}

function CabinetApp() {
  const [ready, setReady] = useState(false);
  const [live, setLive] = useState(false);
  const [opened, setOpened] = useState(false);
  const [state, setState] = useState<State | null>(null);
  const [persistent, setPersistent] = useState(true);
  const [corrupt, setCorrupt] = useState(false);
  const [tab, setTab] = useState<TabId>("today");
  const [clock, setClock] = useState(() => new Date());
  const [wrote, setWrote] = useState(false);
  const wroteTimer = useRef<number | null>(null);
  const stateRef = useRef<State | null>(null);

  useLayoutEffect(() => {
    if (!ready || !state) return;
    setLive(true);
  }, [ready, state]);

  useEffect(() => {
    if (!live) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setOpened(true);
      return;
    }
    const id = window.setTimeout(() => setOpened(true), 700);
    return () => window.clearTimeout(id);
  }, [live]);

  useLayoutEffect(() => {
    if (!ready) return;
    window.scrollTo(0, 0);
  }, [ready, tab]);

  const keep = (next: State) => {
    const stamp = Date.now();
    stateRef.current = next;
    const ok = saveState(next, stamp, true);
    writeDisk(next, stamp);
    setPersistent(ok);
    if (ok) {
      setWrote(true);
      if (wroteTimer.current) window.clearTimeout(wroteTimer.current);
      wroteTimer.current = window.setTimeout(() => setWrote(false), 1200);
    }
    return ok;
  };

  useEffect(() => {
    let stop = false;
    const local = loadState();
    stateRef.current = local.state;
    setState(local.state);
    setPersistent(local.persistent);
    setCorrupt(local.corrupt);
    readDisk().then((disk) => {
      if (stop) return;
      const live = stateRef.current ?? local.state;
      if (!disk) {
        writeDisk(live, readStamp() || Date.now());
        setReady(true);
        return;
      }
      const recovered = sanitize(disk.state);
      if (!recovered) {
        setReady(true);
        return;
      }
      const hasLocal = !!localStorage.getItem(STORAGE_KEY);
      const merged = overlayMarks(hasLocal ? mergeBooks(live, recovered) : recovered);
      if (JSON.stringify(merged.marks) === JSON.stringify(live.marks)) {
        writeDisk(live, readStamp() || disk.stamp);
        setReady(true);
        return;
      }
      stateRef.current = merged;
      const stamp = Math.max(readStamp(), disk.stamp, Date.now());
      saveState(merged, stamp, true);
      writeDisk(merged, stamp);
      setState(merged);
      setPersistent(true);
      setReady(true);
    });
    const flush = () => {
      const body = stateRef.current;
      if (body) keep(body);
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      stop = true;
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const commit = (fn: (s: State) => State) => {
    setState((prev) => {
      if (!prev) return prev;
      const next = fn(prev);
      keep(next);
      return next;
    });
  };

  const today = todayISO(clock);
  const nowMin = nowMinutes(clock);
  const store: Store | null = state ? { state, persistent, corrupt, commit } : null;

  return (
    <div className="min-h-screen overflow-x-hidden bg-paper text-ink">
      {store &&
        (state?.setupStep ? (
          <Wizard store={store} today={today} />
        ) : (
          <>
            {!persistent && (
              <div className="bg-fail px-4 py-2 text-center text-sm text-ink">
                Данные не сохраняются. Скачай копию.
              </div>
            )}
            {corrupt && persistent && (
              <div className="bg-fail px-4 py-2 text-center text-sm text-ink">
                Сохранённая копия не читается. Начни заново или загрузи файл.
              </div>
            )}
            <Shell store={store} tab={tab} setTab={setTab} today={today} nowMin={nowMin} wrote={wrote} />
          </>
        ))}
      {!opened && (
        <main className="fixed inset-0 z-50 flex items-center justify-center bg-paper text-ink">
          <Wordmark loading done={live} onDone={() => setOpened(true)} />
        </main>
      )}
    </div>
  );
}

function Shell({
  store,
  tab,
  setTab,
  today,
  nowMin,
  wrote,
}: {
  store: Store;
  tab: TabId;
  setTab: (t: TabId) => void;
  today: string;
  nowMin: number;
  wrote: boolean;
}) {
  const sem = currentSemester(store.state, today);
  const kept = store.persistent ? (wrote ? "пишу" : "на месте") : "";
  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col">
      <header className="hidden items-end justify-between gap-4 border-b border-line px-5 py-4 md:flex">
        <Wordmark compact />
        <div className="flex items-center gap-4">
          {kept && <p className="font-mono text-xs text-mute">{kept}</p>}
          <nav className="flex items-center gap-1">
            <NavBtn on={tab === "today"} onClick={() => setTab("today")}>Сегодня</NavBtn>
            <NavBtn on={tab !== "today"} onClick={() => setTab("home")}>Кабинет</NavBtn>
          </nav>
        </div>
      </header>
      <div className="flex items-center justify-between gap-3 px-4 pt-3 md:hidden">
        <Wordmark compact />
        {kept && <p className="font-mono text-xs text-mute">{kept}</p>}
      </div>
      <main className="flex-1 px-4 py-4 pb-[calc(5rem+env(safe-area-inset-bottom))] md:px-5 md:pb-8">
        {!sem ? (
          <EmptyTerm store={store} today={today} />
        ) : tab === "home" ? (
          <Home store={store} sem={sem} today={today} nowMin={nowMin} onOpen={setTab} />
        ) : tab === "today" ? (
          <Today store={store} sem={sem} today={today} nowMin={nowMin} />
        ) : tab === "subjects" ? (
          <Subjects store={store} sem={sem} today={today} />
        ) : tab === "diary" ? (
          <Diary store={store} sem={sem} today={today} nowMin={nowMin} />
        ) : tab === "book" || tab === "term" ? (
          <Term store={store} sem={sem} today={today} />
        ) : tab === "tasks" ? (
          <Tasks store={store} sem={sem} today={today} readOnly={isArchive(sem, today)} />
        ) : (
          <Term store={store} sem={sem} today={today} />
        )}
        <Foot />
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-2 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
        <NavBtn dock on={tab === "today"} onClick={() => setTab("today")}>Сегодня</NavBtn>
        <NavBtn dock on={tab !== "today"} onClick={() => setTab("home")}>Кабинет</NavBtn>
      </nav>
    </div>
  );
}

function NavBtn({
  on,
  dock,
  children,
  onClick,
}: {
  on: boolean;
  dock?: boolean;
  children: ReactNode;
  onClick: () => void;
}) {
  if (dock) {
    return (
      <button
        onClick={onClick}
        className={`flex min-h-14 items-center justify-center px-1 text-sm ${on ? "text-gold" : "text-mute"}`}
      >
        {children}
      </button>
    );
  }
  return (
    <button
      onClick={onClick}
      className={`min-h-11 px-3 text-sm ${on ? "text-gold" : "text-mute hover:text-ink"}`}
    >
      {children}
    </button>
  );
}

function Wizard({ store, today }: { store: Store; today: string }) {
  const step = store.state.setupStep ?? 1;
  const sem = store.state.semesters[0];
  return (
    <main className="mx-auto max-w-xl px-4 py-8 pb-28">
      <Wordmark />
      <h1 className="mt-6 font-serif text-3xl">Три шага, потом день</h1>
      <p className="mt-2 text-sm text-mute">
        {step} из 3 · {step === 1 ? "семестр и предметы" : step === 2 ? "неделя" : "первый день"}
      </p>
      {step === 1 && sem && <StepTerm store={store} sem={sem} />}
      {step === 2 && sem && <StepWeek store={store} sem={sem} today={today} />}
      {step === 3 && <StepFirst store={store} today={today} />}
    </main>
  );
}

function StepTerm({ store, sem }: { store: Store; sem: Semester }) {
  const patchSem = (p: Partial<Semester>) =>
    store.commit((s) => ({ ...s, semesters: s.semesters.map((x) => (x.id === sem.id ? { ...x, ...p } : x)) }));
  const bad = !sem.name || sem.end < sem.start || store.state.subjects.filter((x) => x.name.trim()).length === 0;
  return (
    <div className="mt-6 flex flex-col gap-4">
      <Field label="Имя кабинета">
        <input className={control} value={store.state.cabinetName} onChange={(e) => store.commit((s) => ({ ...s, cabinetName: e.target.value.slice(0, 40) }))} />
      </Field>
      <Field label="Семестр">
        <input className={control} value={sem.name} onChange={(e) => patchSem({ name: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Начало">
          <input type="date" className={control} value={sem.start} onChange={(e) => patchSem({ start: e.target.value })} />
        </Field>
        <Field label="Конец">
          <input type="date" className={control} value={sem.end} onChange={(e) => patchSem({ end: e.target.value })} />
        </Field>
      </div>
      <div className="flex flex-col gap-2">
        {store.state.subjects.map((subject) => (
          <Card key={subject.id} className="p-3">
            <div className="grid grid-cols-2 gap-2">
              <input className={control} value={subject.name} aria-label="Название предмета" onChange={(e) => editSubject(store, subject.id, { name: e.target.value })} />
              <input className={control} value={subject.short} aria-label="Короткое имя" maxLength={4} onChange={(e) => editSubject(store, subject.id, { short: e.target.value.toUpperCase() })} />
            </div>
            <p className="mt-2 text-xs text-mute">{subject.countsAs}</p>
            <div className="mt-2 flex justify-end">
              <Btn quiet onClick={() => store.commit((s) => ({ ...s, subjects: s.subjects.filter((x) => x.id !== subject.id) }))}>
                Убрать
              </Btn>
            </div>
          </Card>
        ))}
        <Btn onClick={() => store.commit((s) => ({ ...s, subjects: [...s.subjects, { ...blankSubject(), name: "Новый", short: "НОВ" }] }))}>
          Свой предмет
        </Btn>
      </div>
      <Btn gold disabled={bad} onClick={() => store.commit((s) => ({ ...s, setupStep: 2 }))}>
        Дальше: неделя
      </Btn>
    </div>
  );
}

function StepWeek({ store, sem, today }: { store: Store; sem: Semester; today: string }) {
  const from = today > sem.start && today < sem.end ? today : sem.start;
  const [draft, setDraft] = useState(() => blankSlot(store.state.subjects[0]?.id ?? "", from));
  const visible = store.state.slots.filter((slot) => !slot.activeTo);
  return (
    <div className="mt-6 flex flex-col gap-4">
      <p className="text-sm text-mute">
        Слоты считаются с {formatDay(from)}. Дни до этого не станут пропусками сами.
      </p>
      <Card className="flex flex-col gap-3 p-3">
        <Field label="Предмет">
          <select className={control} value={draft.subjectId} onChange={(e) => setDraft({ ...draft, subjectId: e.target.value })}>
            {store.state.subjects.filter((s) => !s.hidden && s.name).map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </Field>
        <Field label="День">
          <select className={control} value={draft.day} onChange={(e) => setDraft({ ...draft, day: Number(e.target.value) as Slot["day"] })}>
            {WEEKDAYS.map((name, i) => (
              <option key={name} value={i}>{name}</option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Начало"><input type="time" className={control} value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value })} /></Field>
          <Field label="Конец"><input type="time" className={control} value={draft.end} onChange={(e) => setDraft({ ...draft, end: e.target.value })} /></Field>
        </div>
        <Field label="Место или пометка">
          <input className={control} value={draft.place} onChange={(e) => setDraft({ ...draft, place: e.target.value })} />
        </Field>
        <Btn
          gold
          disabled={durationMin(draft.start, draft.end) <= 0 || !draft.subjectId}
          onClick={() => {
            store.commit((s) => ({ ...s, slots: [...s.slots, { ...draft, id: uid(), activeFrom: from }] }));
            setDraft(blankSlot(draft.subjectId, from));
          }}
        >
          Поставить слот
        </Btn>
      </Card>
      <ul className="flex flex-col gap-2">
        {visible.map((slot) => {
          const subject = store.state.subjects.find((s) => s.id === slot.subjectId);
          return (
            <li key={slot.id} className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2">
              <span>
                <span className="font-mono text-gold">{WEEKDAYS[slot.day]} {slot.start}–{slot.end}</span>
                <span className="ml-2">{subject?.name}</span>
              </span>
              <Btn quiet onClick={() => store.commit((s) => ({ ...s, slots: s.slots.filter((x) => x.id !== slot.id) }))}>Убрать</Btn>
            </li>
          );
        })}
      </ul>
      <div className="flex gap-2">
        <Btn onClick={() => store.commit((s) => ({ ...s, setupStep: 1 }))}>Назад</Btn>
        <Btn gold onClick={() => store.commit((s) => ({ ...s, setupStep: 3 }))}>Дальше: первый день</Btn>
      </div>
    </div>
  );
}

function StepFirst({ store, today }: { store: Store; today: string }) {
  const occ = daySlots(store.state, today, today, nowMinutes());
  return (
    <div className="mt-6 flex flex-col gap-3">
      <p className="text-sm text-mute">{formatDayLong(today)}. Отметь то, что уже было, или войди и отметь вечером.</p>
      {occ.length === 0 && <p>На сегодня предметов нет.</p>}
      {occ.map((item) => (
        <SlotRow key={item.slot.id + item.date} store={store} item={item} readOnly={false} />
      ))}
      <Btn gold onClick={() => store.commit((s) => ({ ...s, setupStep: null }))}>Войти в кабинет</Btn>
    </div>
  );
}

const DRAIN_LABEL: Record<string, string> = {
  habit: "Привычка",
  person: "Человек",
  mood: "Настрой",
  other: "Другое",
};

function moneyLabel(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

function Home({
  store,
  sem,
  today,
  nowMin,
  onOpen,
}: {
  store: Store;
  sem: Semester;
  today: string;
  nowMin: number;
  onOpen: (tab: TabId) => void;
}) {
  const [span, setSpan] = useState<Span>("week");
  const [room, setRoom] = useState<string | null>(null);
  const [deeper, setDeeper] = useState("");
  const [asking, setAsking] = useState(false);
  const [voiceErr, setVoiceErr] = useState("");
  const view = overview(store.state, sem, today, span, nowMin);
  const read = readProject(store.state, sem, today, span, nowMin);
  const life = lifeGrade(lifeRows(store, sem, today));
  const fingerprint = `${span}:${view.done}:${view.missed}:${view.slots}:${read.will}`;
  const [fp, setFp] = useState(fingerprint);
  if (fp !== fingerprint) {
    setFp(fingerprint);
    setDeeper("");
    setVoiceErr("");
  }
  const passed = today < sem.start ? 0 : eachDate(sem.start, today > sem.end ? sem.end : today).length;
  const all = eachDate(sem.start, sem.end).length;
  const left = Math.max(0, all - passed);
  const day = visibleDay(store.state, today, today, nowMin);
  const live = day.find((item) => parseMinutes(item.slot.end) > nowMin && item.slot.capture !== "free");
  const liveSubject = live ? store.state.subjects.find((subject) => subject.id === live.slot.subjectId) : undefined;
  const sentence = !live
    ? "День прожит. Завтрашний ты собирается сном."
    : live.slot.capture === "release"
      ? "Ты выкладываешь готовое. Это не работа."
      : becoming(liveSubject?.name ?? "");
  const ask = () => {
    if (asking || deeper) return;
    setAsking(true);
    setVoiceErr("");
    readDeeper({
      data: {
        will: read.will,
        lines: read.lines,
        matters: read.matters.map((item) => ({ name: item.name, grade: item.grade, line: item.line })),
        held: read.held,
        slip: read.slip,
      },
    })
      .then((res) => {
        if (res.ok) setDeeper(res.text);
        else setVoiceErr(res.error);
      })
      .catch(() => setVoiceErr("Голос не ответил."))
      .finally(() => setAsking(false));
  };
  const blocks: { id: TabId; label: string }[] = [
    { id: "diary", label: "Дневник" },
    { id: "subjects", label: "Предметы" },
    { id: "term", label: "Семестр" },
  ];
  const spans: { id: Span; label: string }[] = [
    { id: "week", label: "Неделя" },
    { id: "month", label: "Месяц" },
    { id: "quarter", label: "Квартал" },
    { id: "stage", label: "Этап" },
  ];
  const matter = store.state.subjects.find((subject) => subject.id === room) ?? null;
  const slices: { id: string; label: string }[] = [
    { id: "sleep", label: "Сон" },
    { id: "basis", label: "Основа" },
    { id: "money", label: "Деньги" },
    { id: "drain", label: "Энергия" },
    { id: "pages", label: "Чтение" },
  ];
  const windowPct = view.slots ? Math.round((view.done / view.slots) * 100) : 0;
  return (
    <div className="flex flex-col">
      <header>
        <p className="font-mono text-xs text-gold">{sem.name}</p>
        <h2 className="font-serif text-4xl">Кабинет</h2>
        <p className="mt-1 font-mono text-xs text-mute">день {passed} из {all} · осталось {left}</p>
      </header>
      <button className="mt-5 text-left" onClick={() => onOpen("today")}>
        <span className="block font-serif text-2xl leading-tight">{sentence}</span>
        <span className="mt-1 block font-mono text-xs text-gold">
          {live ? `${live.slot.start}–${live.slot.end} · в день` : "день закрыт · в день"}
        </span>
      </button>
      <p className="mt-4 text-sm text-mute"><span className="text-gold">Точка Б. </span>{store.state.aim}</p>
      <section className="border-b border-line py-4">
        {read.lines.map((line, index) => (
          <p key={line} className={index === 0 ? "text-sm" : "mt-2 text-sm text-mute"}>{line}</p>
        ))}
        {deeper && <p className="mt-3 font-serif text-lg leading-snug">{deeper}</p>}
        {voiceErr && <p className="mt-2 text-sm text-fail">{voiceErr}</p>}
        {!deeper && (
          <button className="mt-3 min-h-11 text-sm text-gold disabled:opacity-40" disabled={asking} onClick={ask}>
            {asking ? "читаю" : "глубже"}
          </button>
        )}
        <p className="mt-2 text-xs text-mute">Само считает из отметок. Глубже читает те же числа и не добавляет дел.</p>
      </section>
      <div className="flex flex-wrap gap-x-4 border-b border-line">
        {spans.map((item) => (
          <button
            key={item.id}
            onClick={() => setSpan(item.id)}
            className={`min-h-11 text-sm ${span === item.id ? "text-gold" : "text-mute"}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-5 border-b border-line">
        {blocks.map((block) => (
          <button key={block.id} onClick={() => onOpen(block.id)} className="min-h-11 text-sm">
            {block.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 border-b border-line">
        {slices.map((item) => (
          <button key={item.id} className="min-h-11 text-sm text-mute" onClick={() => setRoom(item.id)}>
            {item.label}
          </button>
        ))}
      </div>
      <button className="border-b border-line py-4 text-left" onClick={() => setRoom("project")}>
        <span className="flex items-baseline justify-between gap-3">
          <span className="font-serif text-2xl">Весь проект</span>
          <span className="font-mono text-2xl text-gold">{life.rounded ?? "—"}</span>
        </span>
        <span className="mt-1 block text-sm text-mute">{view.slots ? `${view.label}: ${view.done} из ${view.slots}` : `${view.label}: пар ещё нет`}</span>
        <span className="mt-3 block h-px bg-line">
          <span className="block h-px bg-gold" style={{ width: `${windowPct}%` }} />
        </span>
      </button>
      <ul>
        {read.matters.map((item) => (
          <li key={item.id} className="border-b border-line">
            <button className="w-full py-3 text-left" onClick={() => setRoom(item.id)}>
              <span className="flex items-baseline justify-between gap-3">
                <span>{item.name}</span>
                <span className={`font-mono ${item.tone === "slip" ? "text-fail" : "text-gold"}`}>{item.grade}</span>
              </span>
              <span className="mt-1 block text-sm text-mute">{item.line}</span>
              {item.total > 0 && (
                <span className="mt-2 block h-px bg-line">
                  <span className="block h-px bg-gold" style={{ width: `${Math.round((item.done / item.total) * 100)}%` }} />
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {room === "project" && (
        <ProjectWatch store={store} sem={sem} today={today} nowMin={nowMin} span={span} held={read.held} slip={read.slip} onClose={() => setRoom(null)} />
      )}
      {matter && (
        <MatterWatch store={store} sem={sem} today={today} nowMin={nowMin} span={span} subject={matter} onClose={() => setRoom(null)} />
      )}
      {room === "sleep" && <Sheet title="Сон" onClose={() => setRoom(null)}><SleepPane view={view} /></Sheet>}
      {room === "basis" && <Sheet title="Основа" onClose={() => setRoom(null)}><BasisPane view={view} /></Sheet>}
      {room === "money" && <Sheet title="Деньги" onClose={() => setRoom(null)}><MoneyPane view={view} /></Sheet>}
      {room === "drain" && <Sheet title="Энергия" onClose={() => setRoom(null)}><DrainPane view={view} /></Sheet>}
      {room === "pages" && <Sheet title="Библиотека" onClose={() => setRoom(null)}><PagesPane store={store} today={today} span={span} label={view.label} /></Sheet>}
    </div>
  );
}

function ProjectWatch({
  store,
  sem,
  today,
  nowMin,
  span,
  held,
  slip,
  onClose,
}: {
  store: Store;
  sem: Semester;
  today: string;
  nowMin: number;
  span: Span;
  held: string[];
  slip: string[];
  onClose: () => void;
}) {
  const view = overview(store.state, sem, today, span, nowMin);
  const life = lifeGrade(lifeRows(store, sem, today));
  const weeks = lifeByWeek(store.state, sem, today).filter((point) => point.exact !== null).slice(-8);
  const earned = achievements(store.state, sem, today).slice(0, 8);
  return (
    <Sheet title="Весь проект" onClose={onClose}>
      <p className="text-sm text-mute">Зеркало семестра. Фиксация пишется в дневнике. Здесь только чтение того, что уже отмечено.</p>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          <p className="text-xs text-mute">Зачёт жизни</p>
          <p className="font-mono text-4xl text-gold">{life.rounded ?? "—"}</p>
        </div>
        <p className="font-mono text-xs text-mute">{formatExact(life.exact)}</p>
      </div>
      <p className="mt-4 text-xs text-mute">{view.label}</p>
      <div className="mt-2 grid grid-cols-2 gap-3">
        <Mini k="Закрыто" v={view.slots ? `${view.done} из ${view.slots}` : "—"} />
        <Mini k="Посещаемость" v={formatPct(view.attendance)} />
        <Mini k="Пропуски" v={String(view.missed)} bad={view.missed > 0} />
        <Mini k="Тело" v={view.bodyPlanned ? `${view.bodyDone}/${view.bodyPlanned}` : "—"} />
      </div>
      <p className="mt-3 text-sm text-mute">Свободное время в счёт не входит. Выкат закрывает свою пару и не раздувает часы Медиа.</p>
      <p className="mt-3 text-sm">Держится: {held.length ? held.join(", ") : "пока не на чем"}.</p>
      <p className="mt-1 text-sm">Едет: {slip.length ? slip.join(", ") : "явной просадки нет"}.</p>
      <div className="mt-4">
        <p className="text-xs text-mute">Зачёт по неделям</p>
        {weeks.length === 0 ? <p className="mt-1 text-sm text-mute">Недель с оценкой ещё нет.</p> : (
          <div className="mt-2 flex flex-wrap items-end gap-x-4 gap-y-3">
            {weeks.map((point) => (
              <div key={point.weekStart} className="flex flex-col items-center gap-1">
                <span className="font-mono text-xs">{formatExact(point.exact)}</span>
                <span className="h-2 w-2 rounded-full bg-gold" />
                <span className="font-mono text-xs text-mute">{formatShort(point.weekStart)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="mt-4">
        <p className="text-xs text-mute">Собрано из фактов</p>
        {earned.length === 0 ? <p className="mt-1 text-sm text-mute">Пока не из чего собирать.</p> : (
          <ul className="mt-1 flex flex-col gap-1 text-sm">
            {earned.map((item) => (
              <li key={item.id}><span className="font-mono text-mute">{formatShort(item.date)}</span> {item.title}</li>
            ))}
          </ul>
        )}
      </div>
      <p className="mt-4 text-sm text-mute">Новых дел отсюда не появляется.</p>
    </Sheet>
  );
}

function MatterWatch({
  store,
  sem,
  today,
  nowMin,
  span,
  subject,
  onClose,
}: {
  store: Store;
  sem: Semester;
  today: string;
  nowMin: number;
  span: Span;
  subject: Subject;
  onClose: () => void;
}) {
  const asOf = today > sem.end ? sem.end : today;
  const metrics = subjectMetrics(store.state, subject, sem, asOf, nowMin);
  const pace = disciplinePace(store.state, subject.id, sem, today, span, nowMin);
  const voice = readProject(store.state, sem, today, span, nowMin).matters.find((item) => item.id === subject.id);
  const fixes = store.state.marks
    .filter((mark) => mark.subjectId === subject.id && mark.date <= today)
    .sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.start < b.start ? 1 : a.start > b.start ? -1 : 0;
    })
    .slice(0, 12);
  const aims = (store.state.aims ?? []).filter((aim) => aim.subjectId === subject.id);
  const close = (aim: Aim) => {
    store.commit((s) => ({
      ...s,
      aims: (s.aims ?? []).map((item) => (item.id === aim.id ? { ...item, doneOn: item.doneOn ? null : today } : item)),
    }));
  };
  const reading = subject.name === "Reading" || subject.name === "Книги";
  return (
    <Sheet title={subject.name} onClose={onClose}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm">{subject.goal}</p>
          {subject.countsAs && <p className="mt-1 text-xs text-mute">{subject.countsAs}</p>}
        </div>
        <GradeMark m={metrics} />
      </div>
      {voice && <p className="mt-3 text-sm">{voice.line}</p>}
      {voice?.last && <p className="mt-1 text-sm text-mute">Последняя фиксация: {voice.last}</p>}
      <div className="mt-3">
        <Scale k={reading ? "Дни закрыты" : "Пары окна"} done={pace.done} total={pace.total} />
      </div>
      {!reading && (
      <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <Mini k="Посещаемость" v={formatPct(metrics.attendance)} />
        <Mini k="Несоответствие" v={formatPct(metrics.mismatch, true)} bad={metrics.mismatch !== null && metrics.mismatch < 0} />
        <Mini k="Просадка" v={stepDown(metrics)} bad={!!metrics.drawdown} />
        <Mini k="Пропуски" v={metrics.declared ? String(metrics.misses) : "—"} bad={metrics.misses > 0} />
        <Mini k="Серия" v={metrics.declared ? String(metrics.streak) : "—"} />
        <Mini k="Без факта" v={metrics.declared ? `${metrics.drought} дн.` : "—"} bad={metrics.drought >= 3} />
        <Mini k="Часы" v={`${formatHours(metrics.planMinutes)} / ${formatHours(metrics.factMinutes)}`} />
      </div>
      )}
      {!reading && (
      <div className="mt-4">
        <p className="text-xs text-mute">Фиксации</p>
        {fixes.length === 0 ? <p className="mt-1 text-sm text-mute">Пока нет. Отметка ставится в дневнике.</p> : (
          <ul className="mt-1">
            {fixes.map((mark) => {
              const summary = detailSummary(mark).trim();
              return (
                <li key={mark.id} className="border-b border-line py-2">
                  <p className="font-mono text-xs text-mute">
                    {formatShort(mark.date)}
                    {mark.start ? ` · ${mark.start}${mark.end ? `–${mark.end}` : ""}` : ""}
                    {" · "}
                    {KIND_LABEL[mark.status]}
                  </p>
                  {summary && <p className="text-sm">{summary}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      )}
      {subject.name === "Медиа" && <TraceDrawer store={store} subjectId={subject.id} />}
      {reading && (
        <div className="mt-4">
          <Library store={store} from={spanBounds(span, today).start} to={today} label={spanBounds(span, today).label} />
        </div>
      )}
      <AimList
        title="Мелкие"
        aims={aims.filter((aim) => aim.kind === "small")}
        today={today}
        onClose={close}
      />
      <AimList
        title="Дедлайн"
        aims={aims.filter((aim) => aim.kind === "deadline").sort((a, b) => ((a.due ?? "") < (b.due ?? "") ? -1 : 1))}
        today={today}
        onClose={close}
      />
    </Sheet>
  );
}

function SleepPane({ view }: { view: Overview }) {
  const sleep = view.sleep;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-mute">{view.label}. Отбой 22:00. После 23:30 утро режется само.</p>
      <div className="grid grid-cols-2 gap-3">
        <Mini k="Ночей" v={String(sleep.nights)} />
        <Mini k="В срок" v={String(sleep.onTime)} />
        <Mini k="Позже" v={String(sleep.late)} bad={sleep.late > sleep.onTime && sleep.nights > 0} />
        <Mini k="Среднее" v={sleep.avg ?? "—"} />
      </div>
      {sleep.avgLag !== null && (
        <p className="text-sm">
          {sleep.avgLag > 0 ? `В среднем позже на ${sleep.avgLag} мин.` : sleep.avgLag < 0 ? `В среднем раньше на ${-sleep.avgLag} мин.` : "В среднем в срок."}
        </p>
      )}
      {sleep.rows.length === 0 ? <p className="text-sm text-mute">Отметок отбоя нет.</p> : (
        <ul className="flex flex-col gap-2">
          {sleep.rows.map((row) => (
            <li key={row.date}>
              <span className="font-mono text-xs text-mute">{formatDay(row.date)}</span>
              {" "}
              {row.at}
              {row.lag > 0 ? ` · +${row.lag} мин` : row.lag < 0 ? ` · ${row.lag} мин` : " · в срок"}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BasisPane({ view }: { view: Overview }) {
  const total = view.basisYes + view.basisNo;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-mute">{view.label}. Основа сессии: записана или нет. Это не результат сделки.</p>
      <div className="grid grid-cols-2 gap-3">
        <Mini k="Записана" v={String(view.basisYes)} />
        <Mini k="Нет" v={String(view.basisNo)} bad={total > 0 && view.basisNo > view.basisYes} />
      </div>
      {total === 0 && <p className="text-sm text-mute">Сессий с отметкой основы нет.</p>}
    </div>
  );
}

function MoneyPane({ view }: { view: Overview }) {
  const empty = !view.moneyDays && !view.moneyWork;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-mute">{view.label}. Клуб и работа. Числа из дневника, не прогноз.</p>
      <div className="grid grid-cols-2 gap-3">
        <Mini k="Клуб +" v={moneyLabel(view.moneyPlus)} />
        <Mini k="Клуб −" v={moneyLabel(view.moneyMinus)} bad={view.moneyMinus > 0} />
        <Mini k="Работа" v={moneyLabel(view.moneyWork)} />
        <Mini k="Дней с записью" v={String(view.moneyDays)} />
      </div>
      {empty && <p className="text-sm text-mute">В этом окне записей нет.</p>}
    </div>
  );
}

function DrainPane({ view }: { view: Overview }) {
  const peak = [...view.drains].sort((a, b) => b.count - a.count)[0];
  const quiet = !view.drains.some((item) => item.count) && view.lifted.length === 0 && view.thoughts.length === 0;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-mute">{view.label}. Что забирает и что поднимает. Из отметок дня.</p>
      <div className="grid grid-cols-2 gap-3">
        {view.drains.map((item) => (
          <Mini key={item.kind} k={DRAIN_LABEL[item.kind] ?? item.kind} v={String(item.count)} bad={item.count > 0} />
        ))}
      </div>
      {peak && peak.count > 0 && <p className="text-sm">Чаще всего: {DRAIN_LABEL[peak.kind] ?? peak.kind}.</p>}
      {view.names.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {view.names.map((item) => (
            <li key={item.text}>{item.text} <span className="font-mono text-xs text-mute">· {item.count}</span></li>
          ))}
        </ul>
      )}
      {view.lifted.length > 0 && (
        <div>
          <p className="text-xs text-mute">Подняло</p>
          {view.lifted.map((line, index) => <p key={`${index}-${line}`} className="mt-1 text-sm">{line}</p>)}
        </div>
      )}
      {view.thoughts.length > 0 && (
        <div>
          <p className="text-xs text-mute">Мысль</p>
          {view.thoughts.map((line, index) => <p key={`${index}-${line}`} className="mt-1 text-sm">{line}</p>)}
        </div>
      )}
      {quiet && <p className="text-sm text-mute">Тихо. Слива и подъёма в этом окне нет.</p>}
    </div>
  );
}

function PagesPane({ store, today, span, label }: { store: Store; today: string; span: Span; label: string }) {
  const bounds = spanBounds(span, today);
  const end = bounds.end > today ? today : bounds.end;
  return <Library store={store} from={bounds.start} to={end} label={label} />;
}

function sleptLate(state: State, today: string): boolean {
  const yest = addDays(today, -1);
  return state.marks.some((mark) => {
    const at = mark.detail?.sleptAt;
    if (mark.date !== yest || !at) return false;
    return at >= "23:30" || at < "05:00";
  });
}

function becoming(name: string): string {
  if (name === "Trading" || name === "Трейдинг") return "Ты сидишь сессию. Результата не ждёшь.";
  if (name === "Sport" || name === "Спорт") return "Ты тело, которое делает коротко и до конца.";
  if (name === "Работа") return "Ты закрываешь дело и оставляешь вечер себе.";
  if (name === "Reading" || name === "Книги") return "Ты читаешь то, что держит курс.";
  if (name === "Медиа") return "Ты собираешь кадры в план. Это не работа.";
  if (name === "Дом") return "Ты наводишь порядок.";
  if (name === "Свободно") return "Время ещё не занято.";
  if (name === "Wake up" || name === "Утро") return "Ты уже встал. Город ещё спит.";
  if (name === "Slip" || name === "Сон") return "Ты ложишься. Завтрашний ты собирается сейчас.";
  if (name === "Scribing") return "Ты пишешь факт, пока память его не переписала.";
  if (name === "Тело") return "Ты тело. Вечернее касание, не третья тренировка.";
  return "Ты в этом блоке. Не улучшай его, проживи.";
}

function engineBreaks(state: State, today: string): string[] {
  const names = ["Trading", "Трейдинг", "Sport", "Спорт"];
  const hits: string[] = [];
  for (const subject of state.subjects.filter((item) => names.includes(item.name))) {
    let streak = 0;
    for (let i = 1; i <= 4; i += 1) {
      const date = addDays(today, -i);
      if (!state.marks.some((mark) => mark.date === date)) break;
      const rows = visibleDay(state, date, today, 24 * 60).filter((item) => item.slot.subjectId === subject.id);
      if (!rows.length) break;
      if (rows.some((item) => item.kind === "miss" || item.kind === "part")) streak += 1;
      else break;
    }
    if (streak >= 2) hits.push(subject.name);
  }
  return hits;
}

function Today({ store, sem, today, nowMin }: { store: Store; sem: Semester; today: string; nowMin: number }) {
  const readOnly = isArchive(sem, today);
  const [date, setDate] = useState(today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(mondayOf(today), i));
  const occ = visibleDay(store.state, date, today, date === today ? nowMin : date < today ? 24 * 60 : 0);
  const rows = lifeRows(store, sem, today);
  const life = lifeGrade(rows);
  const overdue = store.state.tasks.filter((t) => taskDisplayStatus(t, today) === "overdue");
  const [doneFor, setDoneFor] = useState<Task | null>(null);
  const scored = occ.filter((o) => o.slot.capture !== "free");
  const doneToday = scored.filter((o) => o.kind === "done").length;
  const live = date === today ? occ.find((o) => parseMinutes(o.slot.end) > nowMin) : undefined;
  const liveSubject = live ? store.state.subjects.find((s) => s.id === live.slot.subjectId) : undefined;
  const breaks = date === today ? engineBreaks(store.state, today) : [];
  const sunday = date === today && weekdayMon(today) === 6;
  return (
    <div className="flex flex-col gap-4">
      <header>
        <p className="font-mono text-xs text-gold">{sem.name}</p>
        <h2 className="font-serif text-3xl leading-tight">
          {date === today ? (live?.slot.capture === "release" ? "Ты выкладываешь готовое. Это не работа." : liveSubject ? becoming(liveSubject.name) : "День прожит. Завтрашний ты собирается сном.") : formatDayLong(date)}
        </h2>
        <p className="mt-2 font-mono text-xs text-mute">{formatDayLong(date)}</p>
        {date === today && (
          <p className="mt-1 text-xs text-mute">Зеркало {life.rounded ?? "—"}, не начальник. Закрыто {doneToday} из {scored.length || "—"}.</p>
        )}
      </header>
      <div className="grid grid-cols-7 gap-1">
        {days.map((day) => {
          const plan = visibleDay(store.state, day, today, day === today ? nowMin : day < today ? 24 * 60 : 0).filter((item) => item.slot.capture !== "free");
          const marked = plan.filter((item) => item.kind === "done").length;
          const on = day === date;
          return (
            <button
              key={day}
              onClick={() => setDate(day)}
              className={`min-h-12 px-0.5 py-1 text-center ${on ? "text-gold" : day === today ? "text-ink" : "text-mute"}`}
            >
              <span className="block text-xs">{WEEKDAYS[weekdayMon(day)]}</span>
              <span className="font-mono text-sm">{Number(day.slice(8))}</span>
              <span className={`mx-auto mt-1 block h-0.5 w-4 ${on ? "bg-gold" : "bg-transparent"}`} />
              <span className="block font-mono text-xs text-gold">{marked}/{plan.length}</span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-mute">Под днём: закрыто из пар этого дня. Пустая пара — ещё не нажата, не пропуск.</p>
      {occ.length === 0 ? (
        <Card className="p-4">
          <p>В этот день пар нет.</p>
          {!readOnly && (
            <div className="mt-3">
              <Unplanned store={store} date={date} />
            </div>
          )}
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          <Timeline store={store} occ={occ} readOnly={readOnly} nowMin={date === today ? nowMin : 24 * 60} liveId={live?.slot.id ?? ""} dimPast={date === today} />
          {!readOnly && <Unplanned store={store} date={date} />}
        </div>
      )}
      {breaks.length > 0 && (
        <Card className="p-4">
          <p className="text-xs text-mute">Два дня подряд не закрыто</p>
          <p>{breaks.join(", ")}. Один пропуск — данные. Два — сигнал. Сегодня блок просто делается.</p>
        </Card>
      )}
      {sunday && (
        <Card className="p-4">
          <p className="font-serif text-2xl">Воскресенье</p>
          <p className="mt-1 text-sm text-mute">Единственный день, когда машину можно менять. В остальные дни ты её только живёшь. Новых дел не добавляй.</p>
        </Card>
      )}
      {overdue.length > 0 && (
        <Card className="p-4">
          <p className="text-xs text-mute">Просроченные задания</p>
          <ul className="mt-1 flex flex-col gap-2">
            {overdue.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-2">
                <span className="text-fail">{t.title} · {formatShort(t.due)}</span>
                {!readOnly && <Btn onClick={() => setDoneFor(t)}>Сдано</Btn>}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {doneFor && (
        <DoneSheet
          task={doneFor}
          onClose={() => setDoneFor(null)}
          onSave={(date) => {
            store.commit((s) => ({
              ...s,
              tasks: s.tasks.map((t) => (t.id === doneFor.id ? { ...t, status: "done", doneDate: date } : t)),
            }));
            setDoneFor(null);
          }}
        />
      )}
    </div>
  );
}

function Timeline({
  store,
  occ,
  readOnly,
  nowMin,
  liveId,
  dimPast,
}: {
  store: Store;
  occ: Occurrence[];
  readOnly: boolean;
  nowMin: number;
  liveId: string;
  dimPast: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (!dimPast) {
    return (
      <div>
        <p className="font-mono text-xs text-mute">День</p>
        <DayLines store={store} occ={occ} readOnly={readOnly} liveId="" openId={openId} setOpenId={setOpenId} dim={false} />
      </div>
    );
  }
  const cut = occ.findIndex((item) => parseMinutes(item.slot.end) > nowMin);
  const past = cut === -1 ? occ : occ.slice(0, cut);
  const ahead = cut === -1 ? [] : occ.slice(cut);
  const liveRow = ahead[0]?.slot.id === liveId ? ahead[0] : undefined;
  const later = liveRow ? ahead.slice(1) : ahead;
  return (
    <div className="flex flex-col gap-6">
      {past.length > 0 && (
        <div>
          <p className="font-mono text-xs text-mute">{dimPast ? "Прошло" : "День"}</p>
          <DayLines store={store} occ={past} readOnly={readOnly} liveId="" openId={openId} setOpenId={setOpenId} dim={dimPast} />
        </div>
      )}
      {liveRow && (
        <div>
          {dimPast && <p className="font-mono text-xs text-gold">Сейчас</p>}
          <DayLines store={store} occ={[liveRow]} readOnly={readOnly} liveId={liveId} openId={openId} setOpenId={setOpenId} dim={false} />
        </div>
      )}
      {later.length > 0 && (
        <div>
          <p className="font-mono text-xs text-mute">Дальше</p>
          <DayLines store={store} occ={later} readOnly={readOnly} liveId="" openId={openId} setOpenId={setOpenId} dim={false} />
        </div>
      )}
    </div>
  );
}

function DayLines({
  store,
  occ,
  readOnly,
  liveId,
  openId,
  setOpenId,
  dim,
}: {
  store: Store;
  occ: Occurrence[];
  readOnly: boolean;
  liveId: string;
  openId: string | null;
  setOpenId: (id: string | null) => void;
  dim: boolean;
}) {
  return (
    <div>
      {occ.map((item, index) => {
        const live = item.slot.id === liveId;
        const open = openId === item.slot.id || live;
        const next = occ[index + 1];
        const gap = next && parseMinutes(next.slot.start) > parseMinutes(item.slot.end);
        return (
          <div key={item.slot.id}>
            {open ? (
              <div className="py-2">
                {!live && (
                  <button className="mb-1 min-h-11 text-xs text-mute" onClick={() => setOpenId(null)}>свернуть</button>
                )}
                <SlotRow store={store} item={item} readOnly={readOnly} live={live} />
              </div>
            ) : (
              <button
                className="flex min-h-11 w-full items-baseline gap-3 border-b border-line py-2 text-left"
                onClick={() => setOpenId(item.slot.id)}
              >
                <span className="w-12 shrink-0 font-mono text-xs text-mute">{item.slot.start}</span>
                <span className={`min-w-0 flex-1 truncate ${dim ? "text-mute" : ""}`}>{pairTitle(store, item)}</span>
                <span className={`font-mono ${letterTone(item.kind)}`}>{LETTER[item.kind]}</span>
              </button>
            )}
            {gap && (
              <p className="py-1 font-mono text-xs text-mute">
                {gapLabel(item.slot.end, next.slot.start)} {item.slot.end}–{next.slot.start}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

function pairTitle(store: Store, item: Occurrence): string {
  if (item.slot.capture === "release") return "Выкат";
  return store.state.subjects.find((subject) => subject.id === item.slot.subjectId)?.name ?? "пара";
}

function letterTone(kind: Occurrence["kind"]): string {
  if (kind === "miss") return "text-fail";
  if (kind === "done" || kind === "part") return "text-gold";
  return "text-mute";
}

function FrameLine({ store, item, readOnly }: { store: Store; item: Occurrence; readOnly: boolean }) {
  const name = store.state.subjects.find((s) => s.id === item.slot.subjectId)?.name ?? "";
  const weekend = weekdayMon(item.date) >= 5;
  const frameKey = name === "Свободно" ? (weekend ? "frm-loose" : null) : name === "Работа" ? (weekend ? null : "frm-work") : (FRAME_HOST[name] ?? null);
  if (!frameKey) return null;
  const shot = !!dayMedia(store.state, item.date)?.detail.checks.includes(frameKey);
  return (
    <div className="mt-2">
      <Chip on={shot} disabled={readOnly} onClick={() => store.commit((s) => toggleDayCheck(s, item.date, frameKey))}>
        {frameKey === "frm-loose" ? "Кадр · свой или с Pinterest" : "Кадр"}
      </Chip>
    </div>
  );
}

function ReleasePads({ store, item, readOnly }: { store: Store; item: Occurrence; readOnly: boolean }) {
  const mark = item.mark;
  const promo = !!dayMedia(store.state, item.date)?.detail.checks.includes("frm-promo");
  return (
    <div className="flex flex-wrap gap-2">
      {RELEASE_PLATFORMS.map((platform) => (
        <Chip
          key={platform.id}
          on={!!mark?.detail.checks.includes(platform.id)}
          disabled={readOnly}
          onClick={() => store.commit((s) => togglePlatform(s, item, platform.id))}
        >
          {platform.label}
        </Chip>
      ))}
      <Chip on={false} inert onClick={() => {}}>LinkedIn · позже</Chip>
      <Chip on={promo} disabled={readOnly} onClick={() => store.commit((s) => toggleDayCheck(s, item.date, "frm-promo"))}>
        Кадр · самореклама
      </Chip>
    </div>
  );
}

function SlotRow({ store, item, readOnly, live }: { store: Store; item: Occurrence; readOnly: boolean; live?: boolean }) {
  const subject = store.state.subjects.find((s) => s.id === item.slot.subjectId);
  const bad = item.kind === "miss";
  const good = item.kind === "done";
  const [open, setOpen] = useState(false);
  const capture = item.slot.capture;
  const setStatus = (status: MarkStatus) => store.commit((s) => toggleStatus(s, item.date, item.slot, status));
  const lag = capture === "sleep" && item.mark?.detail.sleptAt ? sleepLag(item.slot.start, item.mark.detail.sleptAt) : null;
  const summary = item.mark ? detailSummary(item.mark) : "";
  const stampSleep = () => {
    if (!subject) return;
    if (item.mark?.detail.sleptAt) {
      store.commit((s) => clearMark(s, item.mark?.id ?? ""));
      return;
    }
    const sleptAt = clockHHMM();
    const mark = item.mark ?? {
      ...blankMark(item.date, subject.id),
      slotId: item.slot.id,
      start: item.slot.start,
      end: item.slot.end,
      minutes: durationMin(item.slot.start, item.slot.end),
    };
    store.commit((s) => upsertMark(s, { ...mark, status: "done", detail: { ...mark.detail, sleptAt } }));
  };
  return (
    <Card className={`p-3 ${live ? "border-gold bg-gold/5" : good ? "border-gold" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-sm text-gold">{item.slot.start}–{item.slot.end}</p>
          <p className="text-lg">
            <span className={`mr-2 inline-block h-2 w-2 rounded-full ${toneClass(subject?.tone ?? 0)}`} />
            {capture === "house" ? "Порядок-чистота" : capture === "im" ? "IM" : capture === "release" ? "Выкат" : subject?.name}
          </p>
          {item.slot.place && item.slot.place !== "порядок-чистота" && item.slot.place !== "IM" && <p className="text-sm text-mute">{item.slot.place}</p>}
          <FrameLine store={store} item={item} readOnly={readOnly} />
          {summary && capture !== "release" && <p className="mt-1 text-sm">{summary}</p>}
          {lag !== null && (
            <p className={`font-mono text-xs ${lag > 0 ? "text-fail" : "text-gold"}`}>
              {lag > 0 ? `позже на ${lag} мин` : lag < 0 ? `раньше на ${-lag} мин` : "в срок"}
            </p>
          )}
        </div>
        <p className={`font-mono text-sm ${bad ? "text-fail" : good || item.kind === "part" ? "text-gold" : "text-mute"}`}>
          {capture === "free" && item.kind !== "done" ? "свободно" : item.kind === "part" ? checkFraction(capture, item.mark, item.date) || KIND_LABEL.part : KIND_LABEL[item.kind]}
        </p>
      </div>
      {(capture === "release" || !readOnly) && (
        <div className="mt-3 flex flex-col gap-2">
          {capture === "release" && <ReleasePads store={store} item={item} readOnly={readOnly} />}
          {!readOnly && capture !== "release" && (capture === "sleep" ? (
            <Btn gold={live || Boolean(item.mark?.detail.sleptAt)} onClick={stampSleep}>{item.mark?.detail.sleptAt ? `Лёг ${item.mark.detail.sleptAt}` : "Лёг"}</Btn>
          ) : checksOf(capture, item.date).length ? (
            <Btn gold={live || item.kind === "done"} onClick={() => setOpen(true)}>
              {item.kind === "done" ? "Закрыто" : checkFraction(capture, item.mark, item.date) || (capture === "wake" ? "Подъём" : "Записать")}
            </Btn>
          ) : capture && capture !== "free" ? (
            <Btn gold={live || item.kind === "done"} onClick={() => setOpen(true)}>{item.kind === "done" ? "Записано" : "Записать"}</Btn>
          ) : (
            <Btn gold={live || item.kind === "done"} onClick={() => setStatus("done")}>{item.kind === "done" ? "Снять" : "Сделано"}</Btn>
          ))}
          {!readOnly && capture !== "free" && (
          <div className="grid grid-cols-3 gap-2">
            <Btn quiet danger={item.kind === "miss"} onClick={() => setStatus("miss")}>{item.kind === "miss" ? "Снять" : "Пропуск"}</Btn>
            <Btn quiet onClick={() => setStatus("moved")}>{item.kind === "moved" ? "Снять" : "Перенос"}</Btn>
            <Btn quiet onClick={() => setStatus("excused")}>{item.kind === "excused" ? "Снять" : "Уважительно"}</Btn>
          </div>
          )}
        </div>
      )}
      {!readOnly && !capture && (
        <button className="mt-2 text-sm text-mute" onClick={() => setOpen(true)}>Уточнить запись</button>
      )}
      {!readOnly && capture && capture !== "sleep" && capture !== "release" && (item.kind === "done" || item.kind === "part") && (
        <button className="mt-2 text-sm text-mute" onClick={() => setOpen(true)}>Поправить запись</button>
      )}
      {!readOnly && capture === "sleep" && (
        <button className="mt-2 text-sm text-mute" onClick={() => setOpen(true)}>Поправить время</button>
      )}
      {open && subject && !capture && (
        <MarkSheet
          store={store}
          subject={subject}
          initial={item.mark ?? {
            ...blankMark(item.date, subject.id),
            slotId: item.slot.id,
            start: item.slot.start,
            end: item.slot.end,
            minutes: durationMin(item.slot.start, item.slot.end),
            status: item.kind === "miss" || item.kind === "moved" || item.kind === "excused" ? item.kind : "done",
          }}
          onClose={() => setOpen(false)}
        />
      )}
      {open && subject && capture && capture !== "release" && (
        <CaptureSheet store={store} item={item} subject={subject} capture={capture} onClose={() => setOpen(false)} />
      )}
    </Card>
  );
}

function gapLabel(end: string, start: string): string {
  if (end === "08:30" && start === "10:00") return "дорога до работы";
  return "пауза";
}

function clockHHMM(d = new Date()): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

const FRAME_HOST: Record<string, string> = {
  "Wake up": "frm-wake",
  "Утро": "frm-wake",
  Trading: "frm-trade",
  Трейдинг: "frm-trade",
  Sport: "frm-sport",
  Спорт: "frm-sport",
  Работа: "frm-work",
  Тело: "frm-body",
  Scribing: "frm-scribe",
  Психология: "frm-scribe",
  Reading: "frm-read",
  Книги: "frm-read",
};

const FRAME_LABEL: Record<string, string> = {
  "frm-wake": "Wake up",
  "frm-trade": "Trading",
  "frm-sport": "Sport",
  "frm-work": "Работа",
  "frm-body": "Тело",
  "frm-scribe": "Scribing",
  "frm-read": "Reading",
  "frm-loose": "Выходной кадр",
  "frm-promo": "Самореклама",
  rel: "Выкат",
  "plat-tg": "Тг-канал",
  "plat-ig": "Instagram + Threads",
  "plat-yt": "YouTube",
};

function mediaSubject(state: State): Subject | undefined {
  return state.subjects.find((s) => s.name === "Медиа");
}

function dayMedia(state: State, date: string): Mark | null {
  const media = mediaSubject(state);
  if (!media) return null;
  return state.marks.find((m) => m.date === date && m.subjectId === media.id && !m.slotId && m.start === "") ?? null;
}

function writeDayMedia(state: State, date: string, patch: (mark: Mark) => Mark): State {
  const media = mediaSubject(state);
  if (!media) return state;
  const existing = dayMedia(state, date) ?? blankMark(date, media.id);
  return upsertMark(state, patch(existing));
}

function toggleDayCheck(state: State, date: string, id: string): State {
  return writeDayMedia(state, date, (mark) => ({
    ...mark,
    status: "done",
    detail: {
      ...mark.detail,
      checks: mark.detail.checks.includes(id)
        ? mark.detail.checks.filter((item) => item !== id)
        : [...mark.detail.checks, id],
    },
  }));
}

const RELEASE_PLATFORMS = [
  { id: "plat-tg", label: "Тг-канал" },
  { id: "plat-ig", label: "Instagram + Threads" },
  { id: "plat-yt", label: "YouTube" },
];

function togglePlatform(state: State, item: Occurrence, id: string): State {
  const slot = item.slot;
  const existing = state.marks.find(
    (mark) => mark.date === item.date && (mark.slotId === slot.id || (mark.subjectId === slot.subjectId && mark.start === slot.start)),
  );
  const mark = existing ?? {
    ...blankMark(item.date, slot.subjectId),
    slotId: slot.id,
    start: slot.start,
    end: slot.end,
    minutes: durationMin(slot.start, slot.end),
  };
  const checks = mark.detail.checks.includes(id)
    ? mark.detail.checks.filter((itemId) => itemId !== id)
    : [...mark.detail.checks, id];
  if (!checks.some((itemId) => RELEASE_PLATFORMS.some((platform) => platform.id === itemId))) {
    return existing ? clearMark(state, existing.id) : state;
  }
  return upsertMark(state, { ...mark, status: "done", detail: { ...mark.detail, checks } });
}

function TraceDrawer({ store, subjectId }: { store: Store; subjectId: string }) {
  const rows = store.state.marks
    .filter((mark) => mark.subjectId === subjectId && mark.status === "done" && (mark.note.trim() || mark.detail.checks.some((id) => id.startsWith("frm-") || id.startsWith("plat-") || id === "rel")))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, 14);
  return (
    <div className="mt-4">
      <p className="text-xs text-mute">Кадры и выкат</p>
      <p className="mt-1 text-sm text-mute">Кадр — кнопка внутри блока, не отдельная пара. Выкат — свой блок, 18:00–19:30, по площадкам. Это не работа агентства.</p>
      {rows.length === 0 ? <p className="mt-2 text-sm text-mute">Пока пусто.</p> : (
        <ul className="mt-2 flex flex-col gap-2">
          {rows.map((mark) => {
            const bits = mark.detail.checks.map((id) => FRAME_LABEL[id]).filter(Boolean);
            return (
              <li key={mark.id} className="border-b border-line pb-2">
                <p className="font-mono text-xs text-mute">{formatShort(mark.date)}{bits.length ? ` · ${bits.join(", ")}` : ""}</p>
                {mark.note.trim() && <p>{mark.note}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const CHECKS: Record<"shower" | "gather" | "order" | "media" | "house" | "im", { id: string; label: string }[]> = {
  shower: [
    { id: "shower", label: "Душ сразу, не через час" },
    { id: "dinner", label: "Ужин до конца, без экрана" },
  ],
  gather: [
    { id: "breakfast", label: "Завтрак. Good nutrition" },
    { id: "packed", label: "Сборы. Вышел собранным" },
  ],
  order: [
    { id: "food", label: "Еда на завтра или заготовка" },
    { id: "clothes", label: "Вещи повешены или сложены" },
    { id: "place", label: "Порядок на месте" },
  ],
  media: [
    { id: "cut", label: "Разобрал кадры недели" },
    { id: "plan", label: "Собрал план выкладки" },
    { id: "made", label: "Сделал кусок контента" },
  ],
  house: [
    { id: "wash", label: "Стирка" },
    { id: "balcony", label: "Балкон: полив, пыль, полы · 10" },
    { id: "hall", label: "Зал: полы, пыль, ковер · 10" },
    { id: "entry", label: "Прихожка: обувь, пыль, полы · 10" },
    { id: "room", label: "Комната: ковер, пыль, вещи · 10" },
    { id: "bath", label: "Ванная, уборная: помыть, полы · 15" },
    { id: "kitchen", label: "Кухня: шкаф, сахар, газплита, раковина, бар, пыль · 15" },
    { id: "balcony2", label: "Балкон-2: пыль, стол, полив, полы · 10" },
  ],
  im: [],
};

const WAKE_CHECKS = [
  { id: "grateful", label: "Благодарен и силён, пока все спят" },
  { id: "silence", label: "Silence" },
  { id: "affirmation", label: "Affirmation" },
  { id: "bmw", label: "BMW" },
  { id: "cian", label: "Дома в циане" },
];

type Step = { kind: "check"; id: string; label: string } | { kind: "rest"; label: string };

const SPORT_STEPS: Step[] = [
  { kind: "check", id: "push", label: "Отжимания · 3 мин · 21 раз" },
  { kind: "rest", label: "Отдых 1 мин" },
  { kind: "check", id: "plank", label: "Планка · 2 мин" },
  { kind: "rest", label: "Отдых 2 мин" },
  { kind: "check", id: "strike", label: "Ударка: руки 1 мин на скорость, ноги с каждой стороны 10 раз, пол и боковой" },
  { kind: "rest", label: "Отдых 2 мин" },
  { kind: "check", id: "face", label: "Лицо · 5 мин: чел 12, мор 12, взгл 12" },
  { kind: "rest", label: "Отдых, вода · 5 мин" },
  { kind: "check", id: "shower", label: "Душ · 10 мин" },
];

const BODY_FORCE: Step[] = [
  { kind: "check", id: "push", label: "Отжимания · 3 мин · 21 раз" },
  { kind: "rest", label: "Отдых 1 мин" },
  { kind: "check", id: "biceps", label: "Бицепс · по 15 раз · 3 подхода · каждый 4 мин" },
  { kind: "rest", label: "Между подходами отдых 1 мин" },
  { kind: "check", id: "triceps", label: "Трицепс · по 20 раз · 3 подхода · каждый 2 мин" },
  { kind: "rest", label: "Между подходами отдых 1 мин" },
  { kind: "check", id: "wings", label: "Крылья · по 20 раз · 3 подхода · каждый 2 мин" },
  { kind: "rest", label: "Между подходами отдых 1 мин" },
  { kind: "check", id: "jump", label: "Ноги · присед с выпрыгиванием с весом · 15 раз" },
];

const BODY_SPEED: Step[] = [
  { kind: "check", id: "push", label: "Отжимания · 3 мин · 21 раз" },
  { kind: "rest", label: "Отдых 1 мин" },
  { kind: "check", id: "side-arms", label: "Руки боковые · по 16 раз" },
  { kind: "rest", label: "Отдых 1 мин" },
  { kind: "check", id: "straight-legs", label: "Ноги прямые · по 16 раз" },
  { kind: "rest", label: "Отдых 1 мин" },
  { kind: "check", id: "straight-arms", label: "Руки прямые · по 16 раз" },
  { kind: "rest", label: "Отдых 1 мин" },
  { kind: "check", id: "side-legs", label: "Ноги боковые · по 16 раз" },
  { kind: "rest", label: "Отдых 1 мин" },
  { kind: "check", id: "hip", label: "Ноги с тазворота · по 10 раз" },
  { kind: "rest", label: "Отдых 1 мин" },
  { kind: "check", id: "spar", label: "Спаринг на скорость · 1 мин · 2 подхода" },
];

const BODY_SUN: Step[] = [
  { kind: "check", id: "stretch", label: "Растяжка · всё время блока" },
];

function bodySteps(date: string): Step[] {
  const day = weekdayMon(date || todayISO());
  if (day === 6) return BODY_SUN;
  if (day === 0 || day === 2 || day === 4) return BODY_FORCE;
  return BODY_SPEED;
}

function stepChecks(steps: Step[]): { id: string; label: string }[] {
  return steps.filter((step): step is { kind: "check"; id: string; label: string } => step.kind === "check");
}

function checksOf(capture: Capture | null | undefined, date?: string): { id: string; label: string }[] {
  if (capture === "wake") return WAKE_CHECKS;
  if (capture === "sport") return stepChecks(SPORT_STEPS);
  if (capture === "body") return stepChecks(bodySteps(date || todayISO()));
  if (capture === "shower" || capture === "gather" || capture === "order" || capture === "media" || capture === "house" || capture === "im") return CHECKS[capture];
  return [];
}

function checkFraction(capture: Capture | null | undefined, mark: Mark | null, date?: string): string {
  const list = checksOf(capture, date ?? mark?.date);
  if (!list.length || !mark) return "";
  const n = list.filter((item) => mark.detail.checks.includes(item.id)).length;
  return n ? `${n}/${list.length}` : "";
}

const DRAINS: { kind: DrainKind; label: string; hint: string }[] = [
  { kind: "habit", label: "Вредная привычка", hint: "какая" },
  { kind: "person", label: "Человек", hint: "имя" },
  { kind: "mood", label: "Настрой", hint: "какой" },
  { kind: "other", label: "Другое", hint: "что именно" },
];

const MOMENTS: { kind: MomentKind; label: string }[] = [
  { kind: "quote", label: "цитата" },
  { kind: "paragraph", label: "абзац" },
  { kind: "thought", label: "мысль" },
  { kind: "idea", label: "идея" },
  { kind: "instruction", label: "наставление" },
];

function momentLabel(kind: MomentKind): string {
  return MOMENTS.find((item) => item.kind === kind)?.label ?? "заметка";
}

function readingSubject(state: State, id: string): boolean {
  const subject = state.subjects.find((item) => item.id === id);
  return subject?.name === "Reading" || subject?.name === "Книги";
}

function marksOfBook(state: State, book: Book): Mark[] {
  const title = book.title.trim().toLocaleLowerCase();
  return state.marks
    .filter((mark) => {
      if (!readingSubject(state, mark.subjectId) || (mark.status !== "done" && mark.status !== "part")) return false;
      if (mark.detail.bookId === book.id) return true;
      return !!title && mark.detail.book.trim().toLocaleLowerCase() === title;
    })
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.start < b.start ? 1 : -1));
}

function stopLine(mark: Mark | undefined): string {
  if (!mark) return "";
  const bits: string[] = [];
  if (mark.detail.pages != null) bits.push(`с. ${mark.detail.pages}`);
  if (mark.detail.stopAt) bits.push(`стоп ${mark.detail.stopAt}`);
  return bits.join(" · ");
}

function fixationDays(state: State, from: string, to: string): number {
  const days = new Set<string>();
  for (const mark of state.marks) {
    if (!readingSubject(state, mark.subjectId) || mark.status !== "done") continue;
    if (from && mark.date < from) continue;
    if (to && mark.date > to) continue;
    days.add(mark.date);
  }
  return days.size;
}

function Library({ store, from, to, label }: { store: Store; from: string; to: string; label: string }) {
  const today = to || todayISO();
  const books = store.state.books ?? [];
  const read = books
    .filter((book) => book.shelf === "read")
    .sort((a, b) => ((b.readOn ?? "") < (a.readOn ?? "") ? -1 : (b.readOn ?? "") > (a.readOn ?? "") ? 1 : a.title.localeCompare(b.title)));
  const plan = books.filter((book) => book.shelf !== "read");
  const latest = (book: Book) => marksOfBook(store.state, book)[0];
  const open = [...plan].sort((a, b) => ((latest(b)?.date ?? "") < (latest(a)?.date ?? "") ? -1 : 1)).find((book) => latest(book));
  const waiting = plan.filter((book) => book.id !== open?.id);
  const [title, setTitle] = useState("");
  const [clash, setClash] = useState(false);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [noteKind, setNoteKind] = useState<MomentKind>("thought");
  const [noteText, setNoteText] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const write = (next: Book[]) => store.commit((s) => ({ ...s, books: next }));
  const add = (shelf: "read" | "plan") => {
    const name = title.trim();
    if (!name) return;
    if (books.some((book) => book.title.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setClash(true);
      return;
    }
    write([...books, { id: uid(), title: name, shelf, readOn: shelf === "read" ? today : null, notes: [] }]);
    setTitle("");
    setClash(false);
  };
  const move = (book: Book, shelf: "read" | "plan") => {
    write(books.map((item) => item.id === book.id ? { ...item, shelf, readOn: shelf === "read" ? item.readOn ?? today : null } : item));
  };
  const rename = (book: Book) => {
    const name = editTitle.trim();
    if (!name) return;
    if (books.some((item) => item.id !== book.id && item.title.toLocaleLowerCase() === name.toLocaleLowerCase())) return;
    write(books.map((item) => item.id === book.id ? { ...item, title: name } : item));
    setEditId(null);
  };
  const drop = (book: Book) => write(books.filter((item) => item.id !== book.id));
  const leaveNote = (book: Book) => {
    const text = noteText.trim();
    if (!text) return;
    write(books.map((item) => item.id === book.id ? { ...item, notes: [...item.notes, { kind: noteKind, text }] } : item));
    setNoteText("");
    setNoteFor(null);
  };
  const openNotes = open
    ? marksOfBook(store.state, open).flatMap((mark) => mark.detail.moments.filter((item) => item.text.trim()).map((item, i) => ({ ...item, key: `${mark.id}-${i}`, date: mark.date })))
    : [];
  const BookName = ({ book }: { book: Book }) => editId === book.id ? (
    <div className="flex flex-col gap-2">
      <input className={control} value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
      <div className="flex gap-2">
        <Btn onClick={() => rename(book)}>Сохранить</Btn>
        <Btn quiet onClick={() => setEditId(null)}>Закрыть</Btn>
      </div>
    </div>
  ) : (
    <button className="text-left font-serif text-xl" onClick={() => { setEditId(book.id); setEditTitle(book.title); }}>{book.title}</button>
  );
  const Stop = ({ book }: { book: Book }) => {
    const mark = latest(book);
    const line = stopLine(mark);
    if (!mark || !line) return null;
    return <p className="font-mono text-xs text-gold">{formatShort(mark.date)} · {line}</p>;
  };
  const Notes = ({ book }: { book: Book }) => {
    const fromDays = marksOfBook(store.state, book).flatMap((mark) =>
      mark.detail.moments.filter((item) => item.text.trim()).map((item, i) => ({ ...item, key: `${mark.id}-${i}`, date: mark.date })),
    );
    return (
      <>
        {book.notes.length > 0 && (
          <ul className="mt-2 flex flex-col gap-2">
            {book.notes.map((note, i) => (
              <li key={`${book.id}-n-${i}`} className="text-sm">
                <span className="text-mute">{momentLabel(note.kind)}. </span>{note.text}
                <button className="ml-2 text-mute" onClick={() => write(books.map((item) => item.id === book.id ? { ...item, notes: item.notes.filter((_, n) => n !== i) } : item))}>убрать</button>
              </li>
            ))}
          </ul>
        )}
        {fromDays.length > 0 && (
          <ul className="mt-2 flex flex-col gap-2">
            {fromDays.map((note) => (
              <li key={note.key} className="text-sm">
                <span className="font-mono text-xs text-gold">{formatShort(note.date)} · </span>
                <span className="text-mute">{momentLabel(note.kind)}. </span>{note.text}
              </li>
            ))}
          </ul>
        )}
        {noteFor === book.id ? (
          <div className="mt-2 flex flex-col gap-2">
            <select className={control} value={noteKind} onChange={(e) => setNoteKind(e.target.value as MomentKind)}>
              {MOMENTS.map((opt) => <option key={opt.kind} value={opt.kind}>{opt.label}</option>)}
            </select>
            <textarea className={control} rows={3} value={noteText} onChange={(e) => setNoteText(e.target.value)} />
            <div className="flex gap-2">
              <Btn onClick={() => leaveNote(book)}>Оставить</Btn>
              <Btn quiet onClick={() => setNoteFor(null)}>Закрыть</Btn>
            </div>
          </div>
        ) : (
          <button className="mt-2 min-h-11 text-sm text-gold" onClick={() => { setNoteFor(book.id); setNoteText(""); setNoteKind("thought"); }}>Заметка</button>
        )}
      </>
    );
  };
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3">
        <Mini k={`Фиксации · ${label}`} v={String(fixationDays(store.state, from, to))} />
        <Mini k="Книг прочитано" v={String(read.length)} />
      </div>
      <p className="text-sm text-mute">День засчитан, когда чтение закрыто. Минуты не считаются. Прочитанные книги — вся полка, не только это окно.</p>
      <div>
        <Field label="Новая книга">
          <input className={control} value={title} onChange={(e) => { setTitle(e.target.value); setClash(false); }} />
        </Field>
        {clash && <p className="mt-1 text-sm text-fail">Такая уже на полке.</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          <Btn onClick={() => add("read")} disabled={!title.trim()}>Уже прочитана</Btn>
          <Btn onClick={() => add("plan")} disabled={!title.trim()}>Ещё не прочитана</Btn>
        </div>
      </div>
      {open && (
        <div>
          <p className="text-xs text-mute">Сейчас</p>
          <div className="mt-2 rounded-lg border border-gold/40 p-3">
            <BookName book={open} />
            <Stop book={open} />
            {openNotes.length > 0 && (
              <ul className="mt-2 flex flex-col gap-2">
                {openNotes.map((item) => (
                  <li key={item.key} className="text-sm">
                    <span className="font-mono text-xs text-gold">{formatShort(item.date)} · </span>
                    <span className="text-mute">{momentLabel(item.kind)}. </span>{item.text}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-1 text-sm text-mute">Книга ещё не закрыта. Вечером фиксация продолжит с этой остановки. Заметки на полку — когда отметишь её прочитанной.</p>
            <div className="mt-2 flex flex-wrap gap-3">
              <button className="min-h-11 text-sm text-gold" onClick={() => move(open, "read")}>Прочитана</button>
              <button className="min-h-11 text-sm text-mute" onClick={() => drop(open)}>Убрать</button>
            </div>
          </div>
        </div>
      )}
      <div>
        <p className="text-xs text-mute">Ещё не прочитано</p>
        {waiting.length === 0 ? <p className="mt-1 text-sm text-mute">{open ? "Других планов нет." : "Планов нет. Сюда ложатся книги, которые только собираешься открыть."}</p> : (
          <ul className="mt-1">
            {waiting.map((book) => (
              <li key={book.id} className="border-b border-line py-3">
                <BookName book={book} />
                <Stop book={book} />
                <div className="mt-1 flex flex-wrap gap-3">
                  <button className="min-h-11 text-sm text-gold" onClick={() => move(book, "read")}>Прочитана</button>
                  <button className="min-h-11 text-sm text-mute" onClick={() => drop(book)}>Убрать</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <p className="text-xs text-mute">Полка прочитанного</p>
        {read.length === 0 ? <p className="mt-1 text-sm text-mute">Пусто. Сюда переносится книга, которую дочитал, и сюда же кладутся уже прочитанные.</p> : (
          <ul className="mt-2 flex flex-col gap-3">
            {read.map((book) => (
              <li key={book.id} className="rounded-lg border border-line p-3">
                <BookName book={book} />
                {book.readOn && <p className="font-mono text-xs text-mute">закрыта {formatShort(book.readOn)}</p>}
                <Stop book={book} />
                <Notes book={book} />
                <div className="mt-2 flex flex-wrap gap-3">
                  <button className="min-h-11 text-sm text-gold" onClick={() => move(book, "plan")}>Вернуть в планы</button>
                  <button className="min-h-11 text-sm text-mute" onClick={() => drop(book)}>Убрать</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function WeekFrames({ state, date }: { state: State; date: string }) {
  const start = mondayOf(date);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const rows = days.flatMap((day) => {
    const mark = dayMedia(state, day);
    if (!mark) return [];
    const labels = mark.detail.checks.map((id) => FRAME_LABEL[id]).filter(Boolean);
    if (mark.note.trim()) labels.push(mark.note.trim());
    if (!labels.length) return [];
    return [{ day, labels }];
  });
  if (!rows.length) return <p className="text-sm text-mute">За эту неделю кадров ещё нет.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((row) => (
        <li key={row.day}>
          <p className="font-mono text-xs text-gold">{formatShort(row.day)}</p>
          <p className="text-sm">{row.labels.join(" · ")}</p>
        </li>
      ))}
    </ul>
  );
}

function Chip({ on, children, onClick, disabled, inert }: { on: boolean; children: ReactNode; onClick: () => void; disabled?: boolean; inert?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled || inert}
      onClick={onClick}
      className={`min-h-11 rounded-lg border px-3 text-left text-sm ${inert ? "border-line text-mute" : on ? "border-gold bg-gold text-paper" : "border-line text-ink"}`}
    >
      {children}
    </button>
  );
}

function CaptureSheet({
  store,
  item,
  subject,
  capture,
  onClose,
}: {
  store: Store;
  item: Occurrence;
  subject: Subject;
  capture: Capture;
  onClose: () => void;
}) {
  const existing = item.mark ?? {
    ...blankMark(item.date, subject.id),
    slotId: item.slot.id,
    start: item.slot.start,
    end: item.slot.end,
    minutes: durationMin(item.slot.start, item.slot.end),
  };
  const [detail, setDetail] = useState<MarkDetail>(() => {
    const base = existing.detail ?? emptyDetail();
    if (capture !== "reading" || base.bookId || base.book.trim()) return base;
    const plans = store.state.books.filter((book) => book.shelf !== "read");
    const book = [...plans].sort((a, b) => {
      const ad = marksOfBook(store.state, a)[0]?.date ?? "";
      const bd = marksOfBook(store.state, b)[0]?.date ?? "";
      return ad < bd ? 1 : ad > bd ? -1 : 0;
    })[0];
    return book ? { ...base, bookId: book.id, book: book.title } : base;
  });
  const [freshTitle, setFreshTitle] = useState("");
  const [note, setNote] = useState(existing.note);
  const list = checksOf(capture, item.date);
  const picked = list.filter((item) => detail.checks.includes(item.id)).length;
  const complete = list.length === 0 || picked === list.length;
  const goalBlock = ["Trading", "Трейдинг", "Sport", "Спорт", "Работа", "Reading", "Книги", "Медиа"].includes(subject.name);
  const payday = item.date.slice(8) === "15";
  const stop = cleanStop(detail.stopAt);
  const readingReady = !!detail.book.trim() && (detail.pages != null || !!stop);
  const save = () => {
    if (capture === "media") {
      if (picked !== list.length) return;
      store.commit((s) => upsertMark(s, {
        ...existing,
        status: "done",
        note: note.trim(),
        detail,
      }));
      onClose();
      return;
    }
    if (capture === "reading" && !readingReady) return;
    if (capture === "sleep" && !detail.sleptAt) return;
    if (list.length > 0 && picked === 0) return;
    store.commit((s) => upsertMark(s, {
      ...existing,
      status: list.length > 0 && !complete ? "part" : "done",
      volume: capture === "reading" ? null : existing.volume,
      detail: {
        ...detail,
        stopAt: capture === "reading" ? stop : detail.stopAt,
        moments: detail.moments.filter((m) => m.text.trim()),
      },
    }));
    onClose();
  };
  const toggleCheck = (id: string) => {
    setDetail({
      ...detail,
      checks: detail.checks.includes(id) ? detail.checks.filter((x) => x !== id) : [...detail.checks, id],
    });
  };
  return (
    <Sheet title={capture === "house" ? "Порядок-чистота" : capture === "im" ? "IM" : subject.name} onClose={onClose}>
      <div className="flex flex-col gap-3">
        {capture === "wake" && (
          <>
            <p className="text-sm text-mute">5:00–5:10. Благодарность и принятие. Город ещё спит, день уже твой.</p>
            <Chip on={detail.checks.includes("grateful")} onClick={() => toggleCheck("grateful")}>Благодарен и силён, пока все спят</Chip>
            <div className="rounded-lg border border-line p-3">
              <p className="font-mono text-xs text-gold">Silence · 5:10–5:15</p>
              <p className="mt-1 text-sm text-mute">Пять минут без слов и без экрана. Сидишь. Дышишь. В голову ещё никто не вошёл.</p>
              <div className="mt-2">
                <Chip on={detail.checks.includes("silence")} onClick={() => toggleCheck("silence")}>Прожил тишину</Chip>
              </div>
            </div>
            <div className="rounded-lg border border-line p-3">
              <p className="font-mono text-xs text-gold">Affirmation · 5:15–5:20</p>
              <p className="mt-1 text-sm text-mute">Вслух, медленно, один раз. После каждой строки пять секунд тишины. Это напоминание о пути, не сказка о том, чего ещё нет.</p>
              <ul className="mt-2 flex flex-col gap-2 text-sm">
                {MORNING_AFFIRMATIONS.map((line) => (
                  <li key={line.en}>
                    <p>{line.en}</p>
                    <p className="text-mute">{line.ru}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-sm">{MORNING_CONTRACT.en}</p>
              <p className="text-sm text-mute">{MORNING_CONTRACT.ru}</p>
              <div className="mt-2">
                <Chip on={detail.checks.includes("affirmation")} onClick={() => toggleCheck("affirmation")}>Произнёс</Chip>
              </div>
            </div>
            <div className="rounded-lg border border-line p-3">
              <p className="font-mono text-xs text-gold">Visualisation · 5:20–5:25</p>
              <p className="mt-1 text-sm text-mute">Пять минут. Две картины, по очереди.</p>
              <div className="mt-2 flex flex-col gap-2">
                <Chip on={detail.checks.includes("bmw")} onClick={() => toggleCheck("bmw")}>BMW</Chip>
                <Chip on={detail.checks.includes("cian")} onClick={() => toggleCheck("cian")}>Дома в циане</Chip>
              </div>
            </div>
          </>
        )}
        {capture === "media" && (
          <>
            <p className="text-sm text-mute">Суббота и воскресенье, 9:00–11:00. Из кадров недели собираешь контент и план выкладки. Это не работа.</p>
            <WeekFrames state={store.state} date={item.date} />
            <Field label="План на неделю">
              <textarea className={control} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </>
        )}
        {capture === "house" && (
          <p className="text-sm text-mute">Суббота, 11:00–13:00. Порядок-чистота. Комната закрыта, когда отмечена.</p>
        )}
        {capture === "im" && (
          <p className="text-sm text-mute">Воскресенье, 11:00–13:00. IM.</p>
        )}
        {capture === "sport" && (
          <p className="text-sm text-mute">5:25–6:00. Отдых между блоками не отмечается.</p>
        )}
        {capture === "body" && (
          <p className="text-sm text-mute">
            {weekdayMon(item.date) === 6
              ? "Воскресенье. Растяжка на всё время блока."
              : `${weekdayMon(item.date) % 2 === 0 ? "Понедельник, среда, пятница." : "Вторник, четверг, суббота."} Отдых между блоками и подходами не отмечается.`}
          </p>
        )}
        {capture === "shower" && (
          <p className="text-sm text-mute">Вечер. Душ после тела. Ужин простой: белок и овощи, тарелка до конца, телефон не на столе.</p>
        )}
        {capture === "gather" && (
          <p className="text-sm text-mute">8:00–8:30. Завтрак и сборы. Душ уже был в спорте.</p>
        )}
        {capture === "order" && (
          <p className="text-sm text-mute">Завтрашний подъём готовится сейчас. Что не собрано вечером, утром уже не соберётся.</p>
        )}
        {(capture === "sport" || capture === "body") && (
          <div className="flex flex-col gap-2">
            {(capture === "sport" ? SPORT_STEPS : bodySteps(item.date)).map((step, index) => step.kind === "rest" ? (
              <p key={`rest-${index}`} className="text-xs text-mute">{step.label}</p>
            ) : (
              <Chip key={step.id} on={detail.checks.includes(step.id)} onClick={() => toggleCheck(step.id)}>{step.label}</Chip>
            ))}
          </div>
        )}
        {capture !== "wake" && capture !== "sport" && capture !== "body" && list.length > 0 && (
          <div className="flex flex-col gap-2">
            {list.map((c) => (
              <Chip key={c.id} on={detail.checks.includes(c.id)} onClick={() => toggleCheck(c.id)}>{c.label}</Chip>
            ))}
          </div>
        )}
        {list.length > 0 && (
          <p className="text-xs text-mute">
            {picked}/{list.length}. Блок закрыт, только когда отмечено всё.{goalBlock ? " Цель на полке от этого не закрывается." : ""}
          </p>
        )}
        {capture === "scribing" && (
          <>
            <Field label="Как прожил мысль дня">
              <textarea className={control} rows={3} placeholder="Новая мысль, которая тянет к цели" value={detail.thought} onChange={(e) => setDetail({ ...detail, thought: e.target.value })} />
            </Field>
            <Field label="Что приближало">
              <input className={control} value={detail.lifted} onChange={(e) => setDetail({ ...detail, lifted: e.target.value })} />
            </Field>
            <div>
              <p className="mb-1 text-sm text-mute">Что сливало энергию</p>
              <div className="flex flex-col gap-2">
                {DRAINS.map((d) => {
                  const row = detail.drains.find((x) => x.kind === d.kind);
                  return (
                    <div key={d.kind} className="flex flex-col gap-2">
                      <Chip
                        on={!!row}
                        onClick={() => setDetail({
                          ...detail,
                          drains: row ? detail.drains.filter((x) => x.kind !== d.kind) : [...detail.drains, { kind: d.kind, comment: "" }],
                        })}
                      >{d.label}</Chip>
                      {row && (
                        <input
                          className={control}
                          placeholder={d.hint}
                          value={row.comment}
                          onChange={(e) => setDetail({
                            ...detail,
                            drains: detail.drains.map((x) => x.kind === d.kind ? { ...x, comment: e.target.value } : x),
                          })}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
              <p className="mt-1 text-xs text-mute">Копится в записях. Сводки по неделям и месяцам ещё нет.</p>
            </div>
            <div>
              <p className="mb-1 text-sm text-mute">Короткий разбор трейдинга</p>
              <div className="grid grid-cols-2 gap-2">
                <Chip on={detail.tradeBasis === true} onClick={() => setDetail({ ...detail, tradeBasis: true })}>Отработал основу</Chip>
                <Chip on={detail.tradeBasis === false} onClick={() => setDetail({ ...detail, tradeBasis: false })}>Нет</Chip>
              </div>
            </div>
            <div>
              <p className="mb-1 text-sm text-mute">Деньги · клуб, $</p>
              <div className="grid grid-cols-[auto_auto_1fr] gap-2">
                <Chip on={detail.clubSign === "+"} onClick={() => setDetail({ ...detail, clubSign: "+" })}>+</Chip>
                <Chip on={detail.clubSign === "-"} onClick={() => setDetail({ ...detail, clubSign: "-" })}>−</Chip>
                <input className={control} inputMode="decimal" placeholder="сумма" value={detail.clubUsd} onChange={(e) => setDetail({ ...detail, clubUsd: e.target.value })} />
              </div>
            </div>
            {payday && (
              <Field label="Деньги · работа, зарплата $">
                <input className={control} inputMode="decimal" placeholder="сумма" value={detail.workUsd} onChange={(e) => setDetail({ ...detail, workUsd: e.target.value })} />
              </Field>
            )}
          </>
        )}
        {capture === "reading" && (
          <>
            <p className="text-sm text-mute">Выбери книгу с полки. Остановка — это страница или время в аудио, не сколько минут ты читал.</p>
            {(() => {
              const plans = store.state.books.filter((book) => book.shelf !== "read");
              const finished = store.state.books.filter((book) => book.shelf === "read");
              const chosen = store.state.books.find((book) => book.id === detail.bookId);
              const prev = chosen ? marksOfBook(store.state, chosen).find((mark) => mark.id !== item.mark?.id) : undefined;
              const plant = () => {
                const name = freshTitle.trim();
                if (!name) return;
                const found = store.state.books.find((book) => book.title.toLocaleLowerCase() === name.toLocaleLowerCase());
                if (found) {
                  setDetail({ ...detail, bookId: found.id, book: found.title });
                  setFreshTitle("");
                  return;
                }
                const id = uid();
                store.commit((s) => ({ ...s, books: [...(s.books ?? []), { id, title: name, shelf: "plan", readOn: null, notes: [] }] }));
                setDetail({ ...detail, bookId: id, book: name });
                setFreshTitle("");
              };
              return (
                <>
                  {plans.length === 0 && finished.length === 0 && <p className="text-sm text-mute">Полка пуста. Добавь книгу сюда, она ляжет в планы.</p>}
                  {plans.map((book) => (
                    <Chip key={book.id} on={detail.bookId === book.id} onClick={() => setDetail({ ...detail, bookId: book.id, book: book.title })}>
                      {book.title}
                    </Chip>
                  ))}
                  {finished.length > 0 && (
                    <div>
                      <p className="mb-1 text-xs text-mute">Уже прочитанные</p>
                      <div className="flex flex-col gap-2">
                        {finished.map((book) => (
                          <Chip key={book.id} on={detail.bookId === book.id} onClick={() => setDetail({ ...detail, bookId: book.id, book: book.title })}>
                            {book.title}
                          </Chip>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input className={control} placeholder="новая, ещё не прочитанная" value={freshTitle} onChange={(e) => setFreshTitle(e.target.value)} />
                    <Btn onClick={plant} disabled={!freshTitle.trim()}>На полку</Btn>
                  </div>
                  {chosen && prev && stopLine(prev) && (
                    <p className="text-sm text-mute">Прошлый раз, {formatShort(prev.date)}: {stopLine(prev)}. Сегодня пишешь новую остановку.</p>
                  )}
                </>
              );
            })()}
            <Field label="Время стопа, если аудио">
              <input className={control} inputMode="numeric" placeholder="1:24:00" value={detail.stopAt} onChange={(e) => setDetail({ ...detail, stopAt: e.target.value })} />
            </Field>
            <Field label="Страница остановки">
              <input className={control} inputMode="numeric" value={detail.pages ?? ""} onChange={(e) => {
                if (e.target.value === "") {
                  setDetail({ ...detail, pages: null });
                  return;
                }
                const n = Number(e.target.value);
                if (Number.isFinite(n)) setDetail({ ...detail, pages: Math.max(0, Math.round(n)) });
              }} />
            </Field>
            <div className="flex flex-col gap-2">
              <p className="text-sm text-mute">Что оставить себе</p>
              {detail.moments.map((m, i) => (
                <div key={i} className="flex flex-col gap-2 rounded-lg border border-line p-2">
                  <select className={control} value={m.kind} onChange={(e) => {
                    const kind = e.target.value as MomentKind;
                    setDetail({ ...detail, moments: detail.moments.map((x, n) => n === i ? { ...x, kind } : x) });
                  }}>
                    {MOMENTS.map((opt) => <option key={opt.kind} value={opt.kind}>{opt.label}</option>)}
                  </select>
                  <textarea className={control} rows={2} value={m.text} onChange={(e) => {
                    const text = e.target.value;
                    setDetail({ ...detail, moments: detail.moments.map((x, n) => n === i ? { ...x, text } : x) });
                  }} />
                  <Btn quiet onClick={() => setDetail({ ...detail, moments: detail.moments.filter((_, n) => n !== i) })}>Убрать</Btn>
                </div>
              ))}
              <Btn onClick={() => setDetail({ ...detail, moments: [...detail.moments, { kind: "thought", text: "" }] })}>Добавить</Btn>
            </div>
          </>
        )}
        {capture === "sleep" && (
          <>
            <p className="text-sm text-mute">Благодарность и принятие. Кнопка ставит фактическое время, план — 22:00.</p>
            <Field label="Лёг в">
              <input type="time" className={control} value={detail.sleptAt} onChange={(e) => setDetail({ ...detail, sleptAt: e.target.value })} />
            </Field>
            <Btn onClick={() => setDetail({ ...detail, sleptAt: clockHHMM() })}>Сейчас</Btn>
          </>
        )}
        <Btn gold disabled={(capture === "media" && !complete) || (capture === "reading" && !readingReady) || (list.length > 0 && picked === 0) || (capture === "sleep" && !detail.sleptAt)} onClick={save}>
          {capture === "reading" && !detail.book.trim() ? "Выбери книгу" : capture === "reading" && !readingReady ? "Запиши остановку" : capture === "media" && !complete ? `Собери план ${picked}/${list.length}` : list.length > 0 && picked === 0 ? "Отметь хотя бы одно" : list.length > 0 && !complete ? `Записать ${picked}/${list.length}` : "Сделано"}
        </Btn>
        {item.mark && (
          <Btn quiet onClick={() => {
            store.commit((s) => clearMark(s, item.mark?.id ?? ""));
            onClose();
          }}>Снять отметку</Btn>
        )}
      </div>
    </Sheet>
  );
}

function Unplanned({ store, date }: { store: Store; date: string }) {
  const [open, setOpen] = useState(false);
  const subject = store.state.subjects.find((s) => !s.hidden);
  if (!subject) return null;
  return (
    <>
      <Btn onClick={() => setOpen(true)}>Внеплановое занятие</Btn>
      {open && (
        <MarkSheet
          store={store}
          subject={subject}
          initial={blankMark(date, subject.id)}
          allowSubject
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function MarkSheet({
  store,
  subject,
  initial,
  allowSubject,
  onClose,
}: {
  store: Store;
  subject: Subject;
  initial: Mark;
  allowSubject?: boolean;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Mark>(initial);
  const current = store.state.subjects.find((s) => s.id === draft.subjectId) ?? subject;
  const minutes = draft.start && draft.end ? durationMin(draft.start, draft.end) : draft.minutes;
  const tasks = store.state.tasks.filter((t) => t.subjectId === draft.subjectId && t.status !== "done");
  const save = () => {
    if (!draft.subjectId || !draft.status) return;
    store.commit((s) => upsertMark(s, { ...draft, minutes: minutes > 0 ? minutes : draft.minutes }));
    onClose();
  };
  return (
    <Sheet title="Запись" onClose={onClose}>
      <div className="flex flex-col gap-3">
        {allowSubject && (
          <Field label="Предмет">
            <select className={control} value={draft.subjectId} onChange={(e) => setDraft({ ...draft, subjectId: e.target.value })}>
              {store.state.subjects.filter((s) => !s.hidden).map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Факт">
          <select className={control} value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as MarkStatus })}>
            <option value="done">сделано</option>
            <option value="miss">пропуск</option>
            <option value="moved">перенос</option>
            <option value="excused">уважительно</option>
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Начало"><input type="time" className={control} value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value })} /></Field>
          <Field label="Конец"><input type="time" className={control} value={draft.end} onChange={(e) => setDraft({ ...draft, end: e.target.value })} /></Field>
        </div>
        <Field label={current.unit || "Объём"}>
          <input className={control} inputMode="decimal" value={draft.volume ?? ""} onChange={(e) => {
            if (e.target.value === "") {
              setDraft({ ...draft, volume: null });
              return;
            }
            const n = Number(e.target.value);
            if (Number.isFinite(n)) setDraft({ ...draft, volume: n });
          }} />
        </Field>
        {draft.status === "done" && (
          <Field label="Оценка занятия">
            <select className={control} value={draft.grade ?? ""} onChange={(e) => setDraft({ ...draft, grade: e.target.value === "" ? null : Number(e.target.value) })}>
              <option value="">нет</option>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
        )}
        <Field label="Что сделал">
          <textarea className={control} rows={3} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
        </Field>
        {tasks.length > 0 && (
          <fieldset>
            <legend className="mb-1 text-sm text-mute">Закрыл задания</legend>
            {tasks.map((t) => (
              <label key={t.id} className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.closedTaskIds.includes(t.id)}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      closedTaskIds: e.target.checked
                        ? [...draft.closedTaskIds, t.id]
                        : draft.closedTaskIds.filter((id) => id !== t.id),
                    })
                  }
                />
                {t.title}
              </label>
            ))}
          </fieldset>
        )}
        <p className="text-xs text-mute">{current.countsAs}</p>
        <Btn gold disabled={!draft.subjectId || !draft.status} onClick={save}>Сохранить</Btn>
      </div>
    </Sheet>
  );
}

function markLetter(kind: Occurrence["kind"]): string {
  if (kind === "done") return "з";
  if (kind === "part") return "ч";
  if (kind === "miss") return "н";
  if (kind === "excused") return "у";
  if (kind === "moved") return "п";
  if (kind === "blank") return "·";
  return "";
}

function markTone(kind: Occurrence["kind"]): string {
  if (kind === "done" || kind === "part") return "border-gold text-gold";
  if (kind === "miss") return "border-fail text-fail";
  if (kind === "excused" || kind === "moved") return "border-line text-ink";
  return "border-line text-mute";
}

function liveOccurrence(store: Store, item: Occurrence, today: string, nowMin: number): Occurrence {
  const clock = item.date === today ? nowMin : item.date < today ? 24 * 60 : 0;
  return visibleDay(store.state, item.date, today, clock).find((row) => row.slot.id === item.slot.id) ?? item;
}

function lessonTitle(name: string | undefined, capture: string | null | undefined): string {
  if (capture === "release") return "Выкат";
  return name || "предмет";
}

function DiaryPage({
  store,
  date,
  today,
  nowMin,
  readOnly,
  onOpen,
  subjectId = "all",
  lock,
}: {
  store: Store;
  date: string;
  today: string;
  nowMin: number;
  readOnly: boolean;
  onOpen: (item: Occurrence) => void;
  subjectId?: string;
  lock?: string;
}) {
  const occ = visibleDay(store.state, date, today, date === today ? nowMin : date < today ? 24 * 60 : 0)
    .filter((item) => subjectId === "all" || item.slot.subjectId === subjectId);
  const bad = conflictsOn(occ);
  const scored = occ.filter((item) => item.slot.capture !== "free");
  const closed = scored.filter((item) => item.kind === "done").length;
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-card">
      <div className="border-b border-line px-3 py-3">
        <p className="font-serif text-2xl">{formatDayLong(date)}</p>
        <p className="font-mono text-xs text-mute">
          {date === today ? "сегодня" : date > today ? "ещё впереди" : "прошедший день"}
          {scored.length ? ` · ${closed} из ${scored.length}` : ""}
        </p>
      </div>
      <div className="grid grid-cols-[1.75rem_4.6rem_1fr_2.4rem] border-b border-line px-3 py-1 font-mono text-xs text-mute">
        <span>№</span>
        <span>время</span>
        <span>урок</span>
        <span>отм</span>
      </div>
      {occ.length === 0 && <p className="px-3 py-4 text-sm text-mute">{subjectId === "all" ? "В расписании этого дня уроков нет." : "В этот день этого предмета нет."}</p>}
      {occ.map((item, i) => {
        const subject = store.state.subjects.find((s) => s.id === item.slot.subjectId);
        const next = occ[i + 1];
        const gap = next && parseMinutes(next.slot.start) > parseMinutes(item.slot.end);
        return (
          <div key={item.slot.id}>
            <button
              className="grid w-full grid-cols-[1.75rem_4.6rem_1fr_2.4rem] items-center border-b border-line px-3 py-2 text-left"
              onClick={() => onOpen(item)}
            >
              <span className="font-mono text-sm text-mute">{i + 1}</span>
              <span className="font-mono text-xs text-gold">
                <span className="block">{item.slot.start}</span>
                <span className="block text-mute">{item.slot.end}</span>
              </span>
              <span>
                <span className="block">{lessonTitle(subject?.name, item.slot.capture)}</span>
                {item.slot.place && <span className="block text-xs text-mute">{item.slot.place}</span>}
                {bad.has(item.slot.id) && <span className="text-xs text-fail">пересечение</span>}
              </span>
              <span className={`inline-flex h-9 w-9 items-center justify-center rounded border font-mono ${markTone(item.kind)}`}>
                {markLetter(item.kind)}
              </span>
            </button>
            {gap && (
              <p className="border-b border-dashed border-line px-3 py-1 font-mono text-xs text-mute">
                {gapLabel(item.slot.end, next.slot.start)} {item.slot.end}–{next.slot.start}
              </p>
            )}
          </div>
        );
      })}
      {lock && <p className="px-3 py-2 text-xs text-mute">{lock}</p>}
      {!lock && readOnly && <p className="px-3 py-2 text-xs text-mute">Архив. Отметки закрыты.</p>}
    </div>
  );
}

function LessonSheet({
  store,
  item,
  readOnly,
  onClose,
  onEdit,
}: {
  store: Store;
  item: Occurrence;
  readOnly: boolean;
  onClose: () => void;
  onEdit: () => void;
}) {
  const subject = store.state.subjects.find((s) => s.id === item.slot.subjectId);
  const [captureOpen, setCaptureOpen] = useState(false);
  const capture = item.slot.capture;
  const ahead = item.date > todayISO();
  const setStatus = (status: MarkStatus) => {
    store.commit((s) => toggleStatus(s, item.date, item.slot, status));
    onClose();
  };
  const stampSleep = () => {
    if (!subject) return;
    if (item.mark?.detail.sleptAt) {
      store.commit((s) => clearMark(s, item.mark?.id ?? ""));
      onClose();
      return;
    }
    const sleptAt = clockHHMM();
    const mark = item.mark ?? {
      ...blankMark(item.date, subject.id),
      slotId: item.slot.id,
      start: item.slot.start,
      end: item.slot.end,
      minutes: durationMin(item.slot.start, item.slot.end),
    };
    store.commit((s) => upsertMark(s, { ...mark, status: "done", detail: { ...mark.detail, sleptAt } }));
    onClose();
  };
  return (
    <Sheet title={`${item.slot.start}–${item.slot.end}`} onClose={onClose}>
      <p className="text-lg">{item.slot.capture === "release" ? "Выкат" : subject?.name}</p>
      <p className="text-sm text-mute">{formatDayLong(item.date)}{item.slot.place ? ` · ${item.slot.place}` : ""}</p>
      {!readOnly && ahead && <p className="mt-3 text-sm text-mute">Отметка откроется в этот день.</p>}
      {item.slot.capture === "release" ? (
        <div className="mt-3 flex flex-col gap-3">
          <ReleasePads store={store} item={item} readOnly={readOnly || ahead} />
          {!readOnly && !ahead && (
            <div className="grid grid-cols-2 gap-2">
              <Btn danger={item.kind === "miss"} onClick={() => setStatus("miss")}>{item.kind === "miss" ? "снять" : "н · пропуск"}</Btn>
              <Btn onClick={() => setStatus("excused")}>{item.kind === "excused" ? "снять" : "у · уважительно"}</Btn>
              <Btn onClick={() => setStatus("moved")}>{item.kind === "moved" ? "снять" : "п · перенос"}</Btn>
            </div>
          )}
        </div>
      ) : !readOnly && !ahead && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          {capture === "sleep" ? (
            <Btn gold={item.kind === "done"} onClick={stampSleep}>{item.mark?.detail.sleptAt ? `Лёг ${item.mark.detail.sleptAt}` : "Лёг"}</Btn>
          ) : capture ? (
            <Btn gold={item.kind === "done"} onClick={() => setCaptureOpen(true)}>Записать</Btn>
          ) : (
            <Btn gold={item.kind === "done"} onClick={() => setStatus("done")}>{item.kind === "done" ? "снять" : "з · сделано"}</Btn>
          )}
          <Btn danger={item.kind === "miss"} onClick={() => setStatus("miss")}>{item.kind === "miss" ? "снять" : "н · пропуск"}</Btn>
          <Btn onClick={() => setStatus("excused")}>{item.kind === "excused" ? "снять" : "у · уважительно"}</Btn>
          <Btn onClick={() => setStatus("moved")}>{item.kind === "moved" ? "снять" : "п · перенос"}</Btn>
        </div>
      )}
      {!readOnly && (
        <button className="mt-3 text-sm text-mute" onClick={onEdit}>Править урок</button>
      )}
      {captureOpen && subject && capture && (
        <CaptureSheet store={store} item={item} subject={subject} capture={capture} onClose={() => { setCaptureOpen(false); onClose(); }} />
      )}
    </Sheet>
  );
}

function SlotSheet({ store, initial, onClose }: { store: Store; initial: Slot; onClose: () => void }) {
  const [draft, setDraft] = useState(initial);
  const exists = store.state.slots.some((s) => s.id === draft.id);
  const save = () => {
    if (durationMin(draft.start, draft.end) <= 0 || !draft.subjectId) return;
    store.commit((s) => ({
      ...s,
      slots: exists ? s.slots.map((x) => (x.id === draft.id ? draft : x)) : [...s.slots, draft],
    }));
    onClose();
  };
  return (
    <Sheet title={exists ? "Урок" : "Новый урок"} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <Field label="Предмет">
          <select className={control} value={draft.subjectId} onChange={(e) => setDraft({ ...draft, subjectId: e.target.value })}>
            {store.state.subjects.filter((s) => !s.hidden).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="День">
          <select className={control} value={draft.day} onChange={(e) => setDraft({ ...draft, day: Number(e.target.value) as Slot["day"] })}>
            {WEEKDAYS.map((name, i) => <option key={name} value={i}>{name}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Начало"><input type="time" className={control} value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value })} /></Field>
          <Field label="Конец"><input type="time" className={control} value={draft.end} onChange={(e) => setDraft({ ...draft, end: e.target.value })} /></Field>
        </div>
        <Field label="Место или пометка">
          <input className={control} value={draft.place} onChange={(e) => setDraft({ ...draft, place: e.target.value })} />
        </Field>
        <Btn gold onClick={save}>Сохранить</Btn>
        {exists && (
          <Btn danger onClick={() => {
            store.commit((s) => ({
              ...s,
              slots: s.marks.some((m) => m.slotId === draft.id)
                ? s.slots.map((x) => (x.id === draft.id ? { ...x, activeTo: addDays(todayISO(), -1) } : x))
                : s.slots.filter((x) => x.id !== draft.id),
            }));
            onClose();
          }}>Убрать урок</Btn>
        )}
      </div>
    </Sheet>
  );
}

function Subjects({ store, sem, today }: { store: Store; sem: Semester; today: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const subject = store.state.subjects.find((s) => s.id === open);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="font-serif text-3xl">Предметы</h2>
        {!isArchive(sem, today) && <Btn onClick={() => setCreating(true)}>Добавить</Btn>}
      </div>
      {store.state.subjects.map((item) => {
        const m = subjectMetrics(store.state, item, sem, today);
        return (
          <button key={item.id} className="text-left" onClick={() => setOpen(item.id)}>
            <Card className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xl">{item.name} {item.hidden && <span className="text-sm text-mute">скрыт</span>}</p>
                  <p className="text-sm text-mute">{item.goal || "Цель не записана"}</p>
                </div>
                <GradeMark m={m} />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 font-mono text-sm sm:grid-cols-4">
                <Mini k="Посещаемость" v={formatPct(m.attendance)} />
                <Mini k="План / факт" v={`${formatHours(m.planMinutes)} / ${formatHours(m.factMinutes)}`} />
                <Mini k="Несоответствие" v={formatPct(m.mismatch, true)} bad={m.mismatch !== null && m.mismatch < 0} />
                <Mini k="Просадка" v={stepDown(m)} bad={!!m.drawdown} />
              </div>
            </Card>
          </button>
        );
      })}
      {subject && <SubjectSheet store={store} sem={sem} today={today} subject={subject} onClose={() => setOpen(null)} />}
      {creating && (
        <SubjectEdit
          store={store}
          initial={blankSubject()}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  );
}

function SubjectSheet({
  store,
  sem,
  today,
  subject,
  onClose,
}: {
  store: Store;
  sem: Semester;
  today: string;
  subject: Subject;
  onClose: () => void;
}) {
  const [edit, setEdit] = useState(false);
  const m = subjectMetrics(store.state, subject, sem, today);
  const notes = store.state.marks
    .filter((mark) => mark.subjectId === subject.id && mark.date >= sem.start && mark.date <= sem.end)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 5);
  const nextTask = store.state.tasks
    .filter((t) => t.subjectId === subject.id && t.status !== "done")
    .sort((a, b) => (a.due > b.due ? 1 : -1))[0];
  const readOnly = isArchive(sem, today);
  return (
    <Sheet title={subject.name} onClose={onClose}>
      <p className="text-sm text-mute">{subject.countsAs}</p>
      <div className="mt-2"><GradeMark m={m} large /></div>
      {subject.name !== "Reading" && subject.name !== "Книги" && (
        <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
          <Mini k="Посещаемость" v={formatPct(m.attendance)} />
          <Mini k="Часы план" v={formatHours(m.planMinutes)} />
          <Mini k="Часы факт" v={formatHours(m.factMinutes)} />
          <Mini k="Несоответствие" v={formatPct(m.mismatch, true)} bad={m.mismatch !== null && m.mismatch < 0} />
          <Mini k="Просадка" v={stepDown(m)} bad={!!m.drawdown} />
          <Mini k="Пропуски" v={String(m.misses)} bad={m.misses > 0} />
          <Mini k="Серия сделано" v={String(m.streak)} />
          <Mini k="Дней без факта" v={String(m.drought)} bad={m.drought > 2} />
        </div>
      )}
      <p className="mt-3 text-sm">Цель: {subject.goal || "не записана"}{subject.goalClosedOn ? ` · закрыта ${formatShort(subject.goalClosedOn)}` : ""}</p>
      {(subject.goal || subject.goalClosedOn) && (
        <p className="mt-1 text-xs text-mute">Закрытие только отмечает, что цель достигнута. Пары и оценка не меняются. Повторное нажатие снимает отметку.</p>
      )}
      {subject.weekHours > 0 && subject.name !== "Reading" && subject.name !== "Книги" && <p className="font-mono text-sm text-mute">Заявлено {subject.weekHours} ч/нед</p>}
      <p className="mt-2 text-sm">Ближайшее задание: {nextTask ? `${nextTask.title} · ${formatShort(nextTask.due)}` : "нет"}</p>
      {subject.name === "Reading" || subject.name === "Книги" ? (
        <div className="mt-4"><Library store={store} from="" to={today} label="всё время" /></div>
      ) : (
        <>
          <h3 className="mt-4 text-sm text-mute">Последние записи</h3>
          <ul className="mt-1 flex flex-col gap-1 text-sm">
            {notes.length === 0 && <li className="text-mute">Пока пусто</li>}
            {notes.map((n) => (
              <li key={n.id}>{formatShort(n.date)} · {KIND_LABEL[n.status === "part" || n.status === "miss" || n.status === "done" || n.status === "excused" || n.status === "moved" ? n.status : "done"]} · {detailSummary(n) || "без текста"}</li>
            ))}
          </ul>
        </>
      )}
      {!readOnly && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Btn onClick={() => setEdit(true)}>Править</Btn>
          {(subject.goal || subject.goalClosedOn) && (
            <Btn
              gold={!!subject.goalClosedOn}
              onClick={() => store.commit((s) => ({
                ...s,
                subjects: s.subjects.map((x) => x.id === subject.id ? { ...x, goalClosedOn: x.goalClosedOn ? null : today } : x),
              }))}
            >{subject.goalClosedOn ? "Цель закрыта" : "Закрыть цель"}</Btn>
          )}
        </div>
      )}
      {edit && <SubjectEdit store={store} initial={subject} onClose={() => setEdit(false)} />}
    </Sheet>
  );
}

function SubjectEdit({ store, initial, onClose }: { store: Store; initial: Subject; onClose: () => void }) {
  const [draft, setDraft] = useState(initial);
  const exists = store.state.subjects.some((s) => s.id === draft.id);
  const save = () => {
    if (!draft.name.trim()) return;
    const today = todayISO();
    const next = { ...draft, short: (draft.short || draft.name.slice(0, 3)).toUpperCase().slice(0, 4) };
    store.commit((s) => ({
      ...s,
      subjects: exists ? s.subjects.map((x) => (x.id === next.id ? next : x)) : [...s.subjects, next],
      slots: next.hidden
        ? s.slots.map((slot) =>
            slot.subjectId === next.id && (slot.activeTo === null || slot.activeTo > today)
              ? { ...slot, activeTo: today }
              : slot,
          )
        : s.slots,
    }));
    onClose();
  };
  return (
    <Sheet title="Предмет" onClose={onClose}>
      <div className="flex flex-col gap-3">
        <Field label="Название"><input className={control} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
        <Field label="Короткое имя"><input className={control} maxLength={4} value={draft.short} onChange={(e) => setDraft({ ...draft, short: e.target.value.toUpperCase() })} /></Field>
        <Field label="Цель семестра"><input className={control} value={draft.goal} onChange={(e) => setDraft({ ...draft, goal: e.target.value })} /></Field>
        <Field label="Что считается занятием"><input className={control} value={draft.countsAs} onChange={(e) => setDraft({ ...draft, countsAs: e.target.value })} /></Field>
        <Field label="Подпись объёма"><input className={control} value={draft.unit} onChange={(e) => setDraft({ ...draft, unit: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Вес">
            <select className={control} value={draft.weight} onChange={(e) => setDraft({ ...draft, weight: Number(e.target.value) as 1 | 2 | 3 })}>
              <option value={1}>1</option>
              <option value={2}>2</option>
              <option value={3}>3</option>
            </select>
          </Field>
          <Field label="Часы в неделю, заявка">
            <input className={control} inputMode="decimal" value={draft.weekHours || ""} onChange={(e) => setDraft({ ...draft, weekHours: Number(e.target.value) || 0 })} />
          </Field>
        </div>
        <Field label="Оттенок">
          <div className="flex gap-2">
            {([0, 1, 2, 3, 4] as Tone[]).map((tone) => (
              <button key={tone} aria-label={`оттенок ${tone + 1}`} className={`h-11 w-11 rounded-lg border ${toneClass(tone)} ${draft.tone === tone ? "border-ink" : "border-transparent"}`} onClick={() => setDraft({ ...draft, tone })} />
            ))}
          </div>
        </Field>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={draft.hidden} onChange={(e) => setDraft({ ...draft, hidden: e.target.checked })} />
          Скрыть. Записи остаются, слоты дальше не идут.
        </label>
        <Btn gold onClick={save}>Сохранить</Btn>
        {exists && (
          <Btn danger onClick={() => {
            const used = store.state.marks.some((m) => m.subjectId === draft.id) || store.state.tasks.some((t) => t.subjectId === draft.id);
            const today = todayISO();
            store.commit((s) => ({
              ...s,
              subjects: used ? s.subjects.map((x) => x.id === draft.id ? { ...x, hidden: true } : x) : s.subjects.filter((x) => x.id !== draft.id),
              slots: used
                ? s.slots.map((x) => x.subjectId === draft.id && (x.activeTo === null || x.activeTo > today) ? { ...x, activeTo: today } : x)
                : s.slots.filter((x) => x.subjectId !== draft.id),
            }));
            onClose();
          }}>{store.state.marks.some((m) => m.subjectId === draft.id) ? "Скрыть, записи остаются" : "Удалить"}</Btn>
        )}
      </div>
    </Sheet>
  );
}

function Diary({ store, sem, today, nowMin }: { store: Store; sem: Semester; today: string; nowMin: number }) {
  const [filter, setFilter] = useState("all");
  const [date, setDate] = useState(today);
  const [monday, setMonday] = useState(mondayOf(today));
  const [month, setMonth] = useState(today.slice(0, 7));
  const [lesson, setLesson] = useState<Occurrence | null>(null);
  const [editing, setEditing] = useState<Slot | null>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const outside = date < sem.start || date > sem.end;
  const readOnly = isArchive(sem, today) || outside;
  const lock = isArchive(sem, today) ? "Архив. Отметки закрыты." : outside ? "Этот день вне семестра." : undefined;
  const pick = (next: string, scroll: boolean) => {
    setDate(next);
    setMonday(mondayOf(next));
    setMonth(next.slice(0, 7));
    if (scroll) pageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const shiftWeek = (step: number) => {
    const nextMonday = addDays(monday, step);
    const index = weekdayMon(date);
    const next = addDays(nextMonday, index);
    setMonday(nextMonday);
    setDate(next);
    setMonth(next.slice(0, 7));
  };
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="font-serif text-3xl">Дневник</h2>
        <p className="mt-1 text-sm text-mute">Уроки дня и отметка в клетке. Пустая клетка — урок ещё не отмечен.</p>
      </div>
      <div className="flex items-center justify-between">
        <Btn onClick={() => shiftWeek(-7)}>Назад</Btn>
        <p className="font-mono text-sm">{formatShort(monday)} – {formatShort(addDays(monday, 6))}</p>
        <Btn onClick={() => shiftWeek(7)}>Дальше</Btn>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {days.map((day) => {
          const plan = visibleDay(store.state, day, today, day === today ? nowMin : day < today ? 24 * 60 : 0).filter((item) => item.slot.capture !== "free" && (filter === "all" || item.slot.subjectId === filter));
          const marked = plan.filter((item) => item.kind === "done").length;
          const on = day === date;
          return (
            <button
              key={day}
              onClick={() => pick(day, false)}
              className={`min-h-12 rounded-lg border px-0.5 py-1 text-center ${on ? "border-gold bg-gold text-paper" : day === today ? "border-gold text-gold" : "border-line text-mute"}`}
            >
              <span className="block text-xs">{WEEKDAYS[weekdayMon(day)]}</span>
              <span className="font-mono text-sm">{Number(day.slice(8))}</span>
              <span className={`block font-mono text-xs ${on ? "text-paper" : "text-gold"}`}>{plan.length ? `${marked}/${plan.length}` : "—"}</span>
            </button>
          );
        })}
      </div>
      <Field label="Предмет">
        <select className={control} value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">все уроки дня</option>
          {store.state.subjects.filter((s) => !s.hidden).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </Field>
      <div ref={pageRef}>
        <DiaryPage
          store={store}
          date={date}
          today={today}
          nowMin={nowMin}
          readOnly={readOnly}
          subjectId={filter}
          lock={lock}
          onOpen={setLesson}
        />
      </div>
      {!readOnly && (
        <Btn onClick={() => {
          const slot = blankSlot(store.state.subjects.find((s) => !s.hidden)?.id ?? "", date > sem.start ? date : sem.start);
          setEditing({ ...slot, day: weekdayMon(date) as Slot["day"] });
        }}>
          Новый урок
        </Btn>
      )}
      <Card className="p-3">
        <div className="mb-2 flex items-center justify-between">
          <Btn quiet onClick={() => setMonth(shiftMonth(month, -1))}>←</Btn>
          <p className="font-mono text-sm">{month}</p>
          <Btn quiet onClick={() => setMonth(shiftMonth(month, 1))}>→</Btn>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center font-mono text-xs">
          {WEEKDAYS.map((d) => <div key={d} className="text-mute">{d}</div>)}
          {daysOfMonth(month).map((d, i) =>
            d ? (
              <button
                key={d}
                onClick={() => pick(d, true)}
                className={`min-h-11 rounded-lg ${d === date ? "bg-gold text-paper" : d === today ? "text-gold" : d > today ? "text-mute" : ""}`}
              >
                {Number(d.slice(8))}
              </button>
            ) : <div key={`e-${i}`} />
          )}
        </div>
      </Card>
      {lesson && (
        <LessonSheet
          store={store}
          item={liveOccurrence(store, lesson, today, nowMin)}
          readOnly={readOnly}
          onClose={() => setLesson(null)}
          onEdit={() => { setEditing(lesson.slot); setLesson(null); }}
        />
      )}
      {editing && <SlotSheet store={store} initial={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function GradeBook({ store, sem, today }: { store: Store; sem: Semester; today: string }) {
  const rows = lifeRows(store, sem, today);
  const life = lifeGrade(rows);
  const points = lifeByWeek(store.state, sem, today);
  const firstScore = points.findIndex((p) => p.exact !== null);
  const shown = firstScore === -1 ? points.slice(-1) : points.slice(firstScore);
  const earned = achievements(store.state, sem, today);
  const asOf = today > sem.end ? sem.end : today;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        {store.state.subjects.filter((subject) => !subject.hidden).map((subject) => {
          const m = subjectMetrics(store.state, subject, sem, asOf);
          return (
            <Card key={subject.id} className="p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p>{subject.name}</p>
                  <p className="font-mono text-xs text-mute">вес {subject.weight}</p>
                </div>
                <GradeMark m={m} />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                <Mini k="Посещаемость" v={formatPct(m.attendance)} />
                <Mini k="Несоответствие" v={formatPct(m.mismatch, true)} bad={m.mismatch !== null && m.mismatch < 0} />
                <Mini k="Просадка" v={stepDown(m)} bad={!!m.drawdown} />
                <Mini k="Пропуски" v={m.declared ? String(m.misses) : "—"} bad={m.misses > 0} />
                <Mini k="Контрольные" v={m.controlsDue ? `${m.controlsOnTime}/${m.controlsDue}` : "—"} />
                <Mini k="Часы" v={`${formatHours(m.planMinutes)} / ${formatHours(m.factMinutes)}`} />
              </div>
            </Card>
          );
        })}
        <Card className="p-3">
          <div className="flex items-end justify-between gap-3">
            <p>Зачёт жизни</p>
            <div className="text-right">
              <p className="font-mono text-3xl text-gold">{life.rounded ?? "—"}</p>
              <p className="font-mono text-xs text-mute">{formatExact(life.exact)}</p>
            </div>
          </div>
        </Card>
        {store.state.subjects.some((s) => s.hidden) && (
          <p className="px-1 text-sm text-mute">
            В заморозке: {store.state.subjects.filter((s) => s.hidden).map((s) => s.name).join(", ")}. В зачёт не входят.
          </p>
        )}
      </div>
      <Card className="p-4">
        <p className="mb-3 text-xs text-mute">Зачёт по неделям этого семестра</p>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          {shown.map((p) => (
            <div key={p.weekStart} className="flex flex-col items-center gap-1">
              <span className="font-mono text-xs">{p.exact === null ? "—" : formatExact(p.exact)}</span>
              <span className="h-2 w-2 rounded-full bg-gold" />
              <span className="font-mono text-xs text-mute">{formatShort(p.weekStart)}</span>
            </div>
          ))}
          {shown.length === 0 && <p className="text-mute">Недель ещё нет</p>}
        </div>
      </Card>
      <Card className="p-4">
        <p className="text-xs text-mute">Собрано из фактов</p>
        <ul className="mt-2 flex flex-col gap-1 text-sm">
          {earned.length === 0 && <li className="text-mute">Пока не из чего собирать</li>}
          {earned.slice(0, 12).map((a) => (
            <li key={a.id}><span className="font-mono text-mute">{formatShort(a.date)}</span> {a.title}</li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function TaskCard({ store, task, today, readOnly = false }: { store: Store; task: Task; today: string; readOnly?: boolean }) {
  const [monday, setMonday] = useState(mondayOf(today));
  const [doneFor, setDoneFor] = useState(false);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const view = taskDisplayStatus(task, today);
  const fixes = task.fixes ?? [];
  const toggle = (date: string) => {
    if (readOnly || date > today) return;
    store.commit((s) => ({
      ...s,
      tasks: s.tasks.map((t) => {
        if (t.id !== task.id) return t;
        const list = t.fixes ?? [];
        const has = list.some((f) => f.date === date);
        const next = has ? list.filter((f) => f.date !== date) : [...list, { id: uid(), date, time: clockHHMM(), note: "" }];
        return { ...t, fixes: next, status: t.status === "done" ? "done" : next.length ? "doing" : "todo" };
      }),
    }));
  };
  const unsurrender = () => {
    store.commit((s) => ({
      ...s,
      tasks: s.tasks.map((t) => t.id === task.id ? { ...t, status: (t.fixes ?? []).length ? "doing" : "todo", doneDate: null } : t),
    }));
  };
  return (
    <Card className="p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p>{task.title}</p>
          <p className="text-sm text-mute">до {formatShort(task.due)}{task.weight === "control" ? " · контрольное" : ""}</p>
        </div>
        <p className={`text-right font-mono text-sm ${view === "overdue" ? "text-fail" : view === "done" ? "text-gold" : "text-mute"}`}>
          {fixes.length}
          <span className="block text-xs">{view === "done" ? "сдано" : view === "overdue" ? "срок прошёл" : "фиксации"}</span>
        </p>
      </div>
      <div className="mt-2 flex items-center justify-between">
        <button className="min-h-11 text-sm text-mute" onClick={() => setMonday(addDays(monday, -7))}>Назад</button>
        <p className="font-mono text-xs text-mute">{formatShort(monday)}</p>
        <button className="min-h-11 text-sm text-mute" onClick={() => setMonday(addDays(monday, 7))}>Дальше</button>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {days.map((date) => {
          const fix = fixes.find((f) => f.date === date);
          const future = date > today;
          return (
            <button
              key={date}
              disabled={readOnly || future}
              onClick={() => toggle(date)}
              className={`min-h-12 rounded border font-mono text-xs ${fix ? "border-gold bg-gold/15 text-gold" : future ? "border-line text-mute/40" : "border-line text-mute"} ${date === today ? "ring-1 ring-gold/50" : ""}`}
            >
              <span className="block">{WEEKDAYS[weekdayMon(date)]}</span>
              <span className="block">{fix ? fix.time || "ф" : Number(date.slice(8))}</span>
            </button>
          );
        })}
      </div>
      {!readOnly && (
        <div className="mt-2">
          {view === "done" ? (
            <Btn onClick={unsurrender}>Снять сдачу</Btn>
          ) : (
            <Btn gold onClick={() => setDoneFor(true)}>Сдать</Btn>
          )}
        </div>
      )}
      {doneFor && (
        <DoneSheet
          task={task}
          onClose={() => setDoneFor(false)}
          onSave={(date) => {
            store.commit((s) => ({
              ...s,
              tasks: s.tasks.map((t) => t.id === task.id ? { ...t, status: "done", doneDate: date } : t),
            }));
            setDoneFor(false);
          }}
        />
      )}
    </Card>
  );
}

function Tasks({ store, sem, today, readOnly }: { store: Store; sem: Semester; today: string; readOnly: boolean }) {
  const [subjectId, setSubjectId] = useState("all");
  const [status, setStatus] = useState("open");
  const [creating, setCreating] = useState(false);
  const items = store.state.tasks
    .map((task) => ({ task, view: taskDisplayStatus(task, today) }))
    .filter(({ task, view }) => (subjectId === "all" || task.subjectId === subjectId) && (status === "all" || (status === "open" ? view !== "done" : view === status)))
    .sort((a, b) => {
      if (a.view === "overdue" && b.view !== "overdue") return -1;
      if (b.view === "overdue" && a.view !== "overdue") return 1;
      return a.task.due < b.task.due ? -1 : 1;
    });
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="font-serif text-3xl">Задания</h2>
        {!readOnly && <Btn onClick={() => setCreating(true)}>Новое</Btn>}
      </div>
      <p className="text-sm text-mute">Нажми день ещё раз, чтобы снять фиксацию. Сдача тоже снимается.</p>
      <div className="grid grid-cols-2 gap-2">
        <select className={control} value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
          <option value="all">все предметы</option>
          {store.state.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select className={control} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="open">открытые</option>
          <option value="all">все</option>
          <option value="done">сданные</option>
          <option value="overdue">просроченные</option>
        </select>
      </div>
      {items.length === 0 && <p className="text-mute">Заданий нет</p>}
      {items.map(({ task }) => <TaskCard key={task.id} store={store} task={task} today={today} readOnly={readOnly} />)}
      {creating && <TaskSheet store={store} today={today} onClose={() => setCreating(false)} />}
    </div>
  );
}

function TaskSheet({
  store,
  today,
  onClose,
  subjectId,
  aimId = null,
}: {
  store: Store;
  today: string;
  onClose: () => void;
  subjectId?: string;
  aimId?: string | null;
}) {
  const first = subjectId ?? store.state.subjects.find((s) => !s.hidden)?.id ?? "";
  const [draft, setDraft] = useState<Task>({ ...blankTask(first, today), aimId });
  return (
    <Sheet title="Задание" onClose={onClose}>
      <div className="flex flex-col gap-3">
        <Field label="Предмет">
          <select className={control} value={draft.subjectId} onChange={(e) => setDraft({ ...draft, subjectId: e.target.value })}>
            {store.state.subjects.filter((s) => !s.hidden).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Название"><input className={control} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
        <Field label="Срок"><input type="date" className={control} value={draft.due} onChange={(e) => setDraft({ ...draft, due: e.target.value })} /></Field>
        <Field label="Вес">
          <select className={control} value={draft.weight} onChange={(e) => setDraft({ ...draft, weight: e.target.value as Task["weight"] })}>
            <option value="normal">обычное</option>
            <option value="control">контрольное</option>
          </select>
        </Field>
        <Btn gold disabled={!draft.title.trim() || !draft.subjectId || !draft.due} onClick={() => {
          store.commit((s) => ({ ...s, tasks: [...s.tasks, draft] }));
          onClose();
        }}>Сохранить</Btn>
      </div>
    </Sheet>
  );
}

function DoneSheet({ task, onClose, onSave }: { task: Task; onClose: () => void; onSave: (date: string) => void }) {
  const [date, setDate] = useState(todayISO());
  return (
    <Sheet title="Дата сдачи" onClose={onClose}>
      <Field label={task.title}>
        <input type="date" className={control} value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <div className="mt-3">
        <Btn gold disabled={!date} onClick={() => onSave(date)}>Отметить сданным</Btn>
      </div>
    </Sheet>
  );
}

function Term({ store, sem, today }: { store: Store; today: string; sem: Semester }) {
  const [incoming, setIncoming] = useState<State | null>(null);
  const [clearing, setClearing] = useState(false);
  const [making, setMaking] = useState(false);
  const readOnly = isArchive(sem, today);
  const passed = today < sem.start ? 0 : eachDate(sem.start, today > sem.end ? sem.end : today).length;
  const all = eachDate(sem.start, sem.end).length;
  const report = today > sem.end || today >= academicTerm(sem.start).session;
  const hours = store.state.subjects.map((subject) => {
    const m = subjectMetrics(store.state, subject, sem, today > sem.end ? sem.end : today);
    return { subject, m };
  });
  const next = nextAcademic(sem.end);
  return (
    <div className="flex flex-col gap-4">
      <header>
        <p className="font-mono text-xs text-gold">{readOnly ? "архив семестра" : "текущий семестр"}</p>
        <h2 className="font-serif text-3xl">{sem.name}</h2>
        <p className="mt-1 font-mono text-xs text-mute">{formatDay(sem.start)} – {formatDay(sem.end)} · день {passed} из {all}</p>
        <p className="mt-2 text-sm text-mute"><span className="font-mono text-xs text-gold">Точка Б · </span>{store.state.aim}</p>
      </header>
      <GradeBook store={store} sem={sem} today={today} />
      {report && <SessionReport hours={hours} sem={sem} />}
      {!readOnly ? (
        <Card className="flex flex-col gap-3 p-4">
          <Field label="Имя кабинета">
            <input className={control} value={store.state.cabinetName} onChange={(e) => store.commit((s) => ({ ...s, cabinetName: e.target.value.slice(0, 40) }))} />
          </Field>
          <Field label="Точка Б">
            <textarea className={control} rows={3} value={store.state.aim} onChange={(e) => store.commit((s) => ({ ...s, aim: e.target.value.slice(0, 220) }))} />
          </Field>
          <Field label="Название">
            <input className={control} value={sem.name} onChange={(e) => store.commit((s) => ({ ...s, semesters: s.semesters.map((x) => x.id === sem.id ? { ...x, name: e.target.value } : x) }))} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Начало">
              <input type="date" className={control} value={sem.start} onChange={(e) => store.commit((s) => ({ ...s, semesters: renameBounds(s, sem.id, e.target.value, sem.end) }))} />
            </Field>
            <Field label="Конец">
              <input type="date" className={control} value={sem.end} onChange={(e) => store.commit((s) => ({ ...s, semesters: renameBounds(s, sem.id, sem.start, e.target.value) }))} />
            </Field>
          </div>
        </Card>
      ) : (
        <Card className="p-4">
          <p>{sem.name}</p>
          <p className="font-mono text-sm text-mute">{formatDay(sem.start)} – {formatDay(sem.end)}</p>
          <p className="mt-2 text-sm text-mute">Архив. Только чтение.</p>
          <Btn className="mt-3" onClick={() => store.commit((s) => ({ ...s, viewSemesterId: null }))}>К текущему</Btn>
        </Card>
      )}
      <Card className="p-4">
        <p className="text-xs text-mute">Вес и часы</p>
        <ul className="mt-2 flex flex-col gap-1 text-sm">
          {hours.map(({ subject, m }) => (
            <li key={subject.id} className="flex justify-between gap-2">
              <span>{subject.name} · вес {subject.weight}</span>
              <span className="font-mono text-mute">{formatHours(m.planMinutes)} план</span>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="p-4">
        <p className="text-xs text-mute">Семестры</p>
        <ul className="mt-2 flex flex-col gap-2">
          {store.state.semesters.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-2">
              <span>{item.name} <span className="font-mono text-xs text-mute">{formatShort(item.start)}–{formatShort(item.end)}</span></span>
              {item.id !== sem.id && (
                <Btn onClick={() => store.commit((s) => ({ ...s, viewSemesterId: item.id === currentLive(s, today)?.id ? null : item.id }))}>Открыть</Btn>
              )}
            </li>
          ))}
        </ul>
        {!making ? <Btn className="mt-3" onClick={() => setMaking(true)}>Следующее полугодие</Btn> : <NewSemester store={store} today={next.start} endHint={next.end} nameHint={next.name} onClose={() => setMaking(false)} />}
      </Card>
      <Card className="flex flex-col gap-2 p-4">
        <Btn onClick={() => download(store.state)}>Скачать копию</Btn>
        <label className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-line px-3 text-sm">
          Загрузить копию
          <input type="file" accept="application/json" className="sr-only" onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              const parsed = sanitize(JSON.parse(await file.text()));
              if (parsed) setIncoming(parsed);
            } catch {
              setIncoming(null);
            }
          }} />
        </label>
        <Btn danger onClick={() => setClearing(true)}>Очистить всё</Btn>
      </Card>
      {incoming && (
        <Sheet title="Загрузить копию" onClose={() => setIncoming(null)}>
          <p className="mb-3 text-sm text-mute">Заменить текущее или добавить к нему?</p>
          <div className="flex gap-2">
            <Btn gold onClick={() => { store.commit(() => incoming); setIncoming(null); }}>Заменить</Btn>
            <Btn onClick={() => { store.commit((s) => mergeState(s, incoming)); setIncoming(null); }}>Добавить</Btn>
          </div>
        </Sheet>
      )}
      {clearing && (
        <Sheet title="Очистить всё" onClose={() => setClearing(false)}>
          <p className="mb-3 text-sm">Отметки и задания сотрутся. Сетка этапа 1 вернётся: утро, трейдинг, работа, тело, психология, сон.</p>
          <Btn danger onClick={() => { store.commit(() => freshState()); setClearing(false); }}>Да, очистить</Btn>
        </Sheet>
      )}
    </div>
  );
}

function SessionReport({
  hours,
  sem,
}: {
  hours: { subject: Subject; m: ReturnType<typeof subjectMetrics> }[];
  sem: Semester;
}) {
  const weak = hours.filter(({ subject, m }) => !subject.hidden && m.declared && ((m.attendance !== null && m.attendance < 0.75) || m.misses >= 8));
  const held = hours.filter(({ subject, m }) => !subject.hidden && m.declared && !weak.some((row) => row.subject.id === subject.id));
  return (
    <Card className="p-4">
      <p className="text-xs text-mute">Отчёт семестра</p>
      <p className="mt-1 font-serif text-2xl">{sem.name}</p>
      <p className="mt-2 text-sm text-mute">Сессия. Это не новый дневник. Это то, что полугодие уже насчитало.</p>
      <p className="mt-3 text-sm">Держится: {held.length ? held.map(({ subject }) => subject.name).join(", ") : "пока не на чем держать"}.</p>
      <p className="mt-1 text-sm">В следующее полугодие тащить внимательнее: {weak.length ? weak.map(({ subject }) => subject.name).join(", ") : "нет явной просадки"}.</p>
    </Card>
  );
}

function NewSemester({ store, today, onClose, endHint, nameHint }: { store: Store; today: string; onClose: () => void; endHint?: string; nameHint?: string }) {
  const [name, setName] = useState(nameHint ?? "Новый семестр");
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(endHint ?? today);
  const overlap = store.state.semesters.some((s) => !(end < s.start || start > s.end));
  return (
    <div className="mt-3 flex flex-col gap-2">
      <input className={control} value={name} onChange={(e) => setName(e.target.value)} />
      <div className="grid grid-cols-2 gap-2">
        <input type="date" className={control} value={start} onChange={(e) => setStart(e.target.value)} />
        <input type="date" className={control} value={end} onChange={(e) => setEnd(e.target.value)} />
      </div>
      {overlap && <p className="text-sm text-fail">Границы пересекают другой семестр.</p>}
      <Btn gold disabled={!name || end < start || overlap} onClick={() => {
        const id = uid();
        store.commit((s) => ({ ...s, viewSemesterId: null, semesters: [...s.semesters, { id, name, start, end }] }));
        onClose();
      }}>Создать</Btn>
    </div>
  );
}

function EmptyTerm({ store, today }: { store: Store; today: string }) {
  return (
    <Card className="p-4">
      <p>На эту дату семестр не задан.</p>
      <div className="mt-3">
        <NewSemester store={store} today={today} onClose={() => undefined} />
      </div>
    </Card>
  );
}

function GradeMark({
  m,
  large,
}: {
  m: { declared: boolean; gradeRounded: number | null; gradeExact: number | null };
  large?: boolean;
}) {
  const label = gradeLabel(m);
  const numeric = m.gradeRounded !== null;
  return (
    <div className="text-right">
      <p className={numeric ? `font-mono text-gold ${large ? "text-4xl" : "text-3xl"}` : "text-sm text-mute"}>{label}</p>
      {numeric && <p className="font-mono text-xs text-mute">{formatExact(m.gradeExact)}</p>}
    </div>
  );
}

function stepDown(m: { drawdown: number | null; gradeExact: number | null }): string {
  if (m.drawdown === null || m.gradeExact === null) return "—";
  if (m.drawdown <= 0) return "0";
  const peak = Math.round((m.gradeExact + m.drawdown) * 10) / 10;
  return `${formatExact(peak)} → ${formatExact(m.gradeExact)}`;
}

function Goals({
  store,
  sem,
  today,
  nowMin,
  span,
}: {
  store: Store;
  sem: Semester;
  today: string;
  nowMin: number;
  span: Span;
}) {
  const aims = store.state.aims ?? [];
  const rank = (name: string) => {
    if (name === "Trading" || name === "Трейдинг") return 0;
    if (name === "Sport" || name === "Спорт") return 1;
    if (name === "Работа") return 2;
    if (name === "Reading" || name === "Книги") return 3;
    if (name === "Медиа") return 4;
    return 9;
  };
  const disciplines = store.state.subjects
    .filter((s) => !s.hidden && rank(s.name) < 9)
    .map((subject) => {
      const pace = disciplinePace(store.state, subject.id, sem, today, span, nowMin);
      const mine = aims.filter((aim) => aim.subjectId === subject.id);
      return { subject, pace, mine };
    })
    .sort((a, b) => rank(a.subject.name) - rank(b.subject.name));
  const ids = new Set(disciplines.map((row) => row.subject.id));
  const scoped = aims.filter((aim) => ids.has(aim.subjectId));
  const full = disciplines.filter((row) => row.pace.total > 0 && row.pace.done === row.pace.total).length;
  const late = scoped.filter((aim) => aim.kind === "deadline" && aim.due && aim.due < today && !aim.doneOn).length;
  const smallDone = scoped.filter((aim) => aim.kind === "small" && aim.doneOn).length;
  const smallAll = scoped.filter((aim) => aim.kind === "small").length;
  const deadDone = scoped.filter((aim) => aim.kind === "deadline" && aim.doneOn).length;
  const deadAll = scoped.filter((aim) => aim.kind === "deadline").length;
  const close = (aim: Aim) => {
    store.commit((s) => ({
      ...s,
      aims: (s.aims ?? []).map((item) => item.id === aim.id ? { ...item, doneOn: item.doneOn ? null : today } : item),
    }));
  };
  const [openId, setOpenId] = useState<string | null>(null);
  const open = disciplines.find((row) => row.subject.id === openId) ?? null;
  return (
    <Card className="p-4">
      <p className="text-xs text-mute">Цели</p>
      <p className="mt-2 text-sm"><span className="font-mono text-xs text-gold">Точка Б · </span>{store.state.aim}</p>
      <p className="mt-1 text-sm text-mute">Пять областей. Медиа — кадры, план и выкат, не работа агентства. Языки молчат до фундамента. Остальное — привычки.</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Scale k="Дисциплины закрыты" done={full} total={disciplines.length} />
        <Scale k="Мелкие" done={smallDone} total={smallAll} />
        <Scale k="Дедлайны" done={deadDone} total={deadAll} />
        <div>
          <p className="text-xs text-mute">Просрочено</p>
          <p className={`font-mono text-lg ${late ? "text-fail" : "text-gold"}`}>{late}</p>
        </div>
      </div>
      <ul className="mt-4 flex flex-col">
        {disciplines.map(({ subject, pace, mine }) => {
          const small = mine.filter((aim) => aim.kind === "small");
          const deadlines = mine.filter((aim) => aim.kind === "deadline");
          const smallClosed = small.filter((aim) => aim.doneOn).length;
          const deadClosed = deadlines.filter((aim) => aim.doneOn).length;
          return (
            <li key={subject.id} className="border-t border-line">
              <button className="flex w-full flex-col gap-2 py-3 text-left" onClick={() => setOpenId(subject.id)}>
                <span className="flex items-baseline justify-between gap-3">
                  <span>{subject.name}</span>
                  <span className="font-mono text-xs text-gold">войти</span>
                </span>
                <Scale k="Пары" done={pace.done} total={pace.total} />
                <span className="font-mono text-xs text-mute">
                  цели {small.length + deadlines.length ? `${smallClosed + deadClosed}/${small.length + deadlines.length}` : "—"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {open && (
        <Sheet title={open.subject.name} onClose={() => setOpenId(null)}>
          <p className="text-sm text-mute">{open.subject.goal}</p>
          <p className="mt-1 text-xs text-mute">Цель — результат окна. Пара дня к цели не относится. Повторное нажатие снимает отметку.</p>
          <div className="mt-3">
            <Scale k="Пары за период" done={open.pace.done} total={open.pace.total} />
          </div>
          {open.subject.name === "Медиа" && <TraceDrawer store={store} subjectId={open.subject.id} />}
          <AimList
            title="Мелкие"
            aims={open.mine.filter((aim) => aim.kind === "small")}
            today={today}
            onClose={close}
          />
          <AimList
            title="Дедлайн"
            aims={open.mine.filter((aim) => aim.kind === "deadline").sort((a, b) => (a.due ?? "") < (b.due ?? "") ? -1 : 1)}
            today={today}
            onClose={close}
          />
        </Sheet>
      )}
    </Card>
  );
}

function AimList({
  title,
  aims,
  today,
  onClose,
}: {
  title: string;
  aims: Aim[];
  today: string;
  onClose: (aim: Aim) => void;
}) {
  if (!aims.length) return null;
  return (
    <div className="mt-4">
      <p className="text-xs text-mute">{title}</p>
      <ul className="mt-1 flex flex-col">
        {aims.map((aim) => {
          const overdue = !!aim.due && aim.due < today && !aim.doneOn;
          return (
            <li key={aim.id} className="border-b border-line py-2">
              <div className="flex items-center justify-between gap-2">
                <span className={aim.doneOn ? "text-gold" : overdue ? "text-fail" : ""}>
                  {aim.title}{aim.due ? ` · ${formatShort(aim.due)}` : ""}
                </span>
                <button className="min-h-11 text-sm text-mute" onClick={() => onClose(aim)}>{aim.doneOn ? "снять" : "закрыть"}</button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Scale({ k, done, total }: { k: string; done: number; total: number }) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div>
      <div className="mb-1 flex justify-between gap-2 text-xs text-mute">
        <span>{k}</span>
        <span className="font-mono">{total ? `${done}/${total}` : "—"}</span>
      </div>
      <div className="h-1.5 rounded-full bg-paper">
        <div className="h-1.5 rounded-full bg-gold" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Mini({ k, v, bad }: { k: string; v: string; bad?: boolean }) {
  return (
    <div>
      <p className="text-xs text-mute">{k}</p>
      <p className={`font-mono ${bad ? "text-fail" : "text-ink"}`}>{v}</p>
    </div>
  );
}

function lifeRows(store: Store, sem: Semester, today: string) {
  return store.state.subjects.map((subject) => {
    const m = subjectMetrics(store.state, subject, sem, today);
    return { weight: subject.weight, gradeExact: m.gradeExact, declared: m.declared };
  });
}

function gradeLabel(m: { declared: boolean; gradeRounded: number | null }): string {
  if (!m.declared) return "не заявлен";
  if (m.gradeRounded === null) return "без оценки";
  return String(m.gradeRounded);
}

function nameOf(store: Store, id: string): string {
  return store.state.subjects.find((s) => s.id === id)?.name ?? "предмет";
}

function uniqueSubjects(store: Store, occ: Occurrence[]): string[] {
  const ids = [...new Set(occ.map((o) => o.slot.subjectId))];
  return ids.map((id) => nameOf(store, id));
}

function editSubject(store: Store, id: string, patch: Partial<Subject>) {
  store.commit((s) => ({ ...s, subjects: s.subjects.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
}

function daysOfMonth(cursor: string): Array<string | null> {
  const [y, m] = cursor.split("-").map(Number);
  if (!y || !m) return [];
  const first = new Date(y, m - 1, 1, 12);
  const count = new Date(y, m, 0, 12).getDate();
  const lead = (first.getDay() + 6) % 7;
  const cells: Array<string | null> = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= count; d += 1) {
    cells.push(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
  }
  return cells;
}

function shiftMonth(cursor: string, delta: number): string {
  const [y, m] = cursor.split("-").map(Number);
  const d = new Date(y || 2026, (m || 1) - 1 + delta, 1, 12);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function download(state: State) {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ds-${todayISO()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function renameBounds(state: State, id: string, start: string, end: string) {
  if (!start || !end || end < start) return state.semesters;
  const overlap = state.semesters.some((s) => s.id !== id && !(end < s.start || start > s.end));
  if (overlap) return state.semesters;
  return state.semesters.map((s) => (s.id === id ? { ...s, start, end } : s));
}

function currentLive(state: State, today: string): Semester | null {
  return state.semesters.find((s) => today >= s.start && today <= s.end) ?? null;
}
