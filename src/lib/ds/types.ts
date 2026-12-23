export type Tone = 0 | 1 | 2 | 3 | 4;

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type MarkStatus = "done" | "part" | "miss" | "excused" | "moved";

export type TaskWeight = "normal" | "control";

export type TaskStatus = "todo" | "doing" | "done";

export type Subject = {
  id: string;
  name: string;
  short: string;
  tone: Tone;
  goal: string;
  weekHours: number;
  weight: 1 | 2 | 3;
  unit: string;
  countsAs: string;
  hidden: boolean;
  goalClosedOn: string | null;
};

export type Slot = {
  id: string;
  subjectId: string;
  day: Weekday;
  start: string;
  end: string;
  place: string;
  activeFrom: string;
  activeTo: string | null;
  capture: Capture | null;
};

export type Capture = "wake" | "sport" | "body" | "shower" | "gather" | "order" | "scribing" | "reading" | "sleep" | "media" | "house" | "im" | "free" | "release";

export type DrainKind = "habit" | "person" | "mood" | "other";

export type MomentKind = "quote" | "paragraph" | "thought" | "idea" | "instruction";

export type MarkDetail = {
  checks: string[];
  thought: string;
  drains: { kind: DrainKind; comment: string }[];
  lifted: string;
  tradeBasis: boolean | null;
  clubSign: "" | "+" | "-";
  clubUsd: string;
  workUsd: string;
  book: string;
  bookId: string;
  pages: number | null;
  stopAt: string;
  moments: { kind: MomentKind; text: string }[];
  sleptAt: string;
};

export type Mark = {
  id: string;
  date: string;
  subjectId: string;
  slotId: string | null;
  start: string;
  end: string;
  minutes: number;
  status: MarkStatus;
  volume: number | null;
  grade: number | null;
  note: string;
  closedTaskIds: string[];
  detail: MarkDetail;
};

export type Fix = {
  id: string;
  date: string;
  time: string;
  note: string;
};

export type AimKind = "small" | "deadline";

export type Aim = {
  id: string;
  subjectId: string;
  kind: AimKind;
  title: string;
  due: string | null;
  doneOn: string | null;
};

export type Task = {
  id: string;
  subjectId: string;
  title: string;
  due: string;
  weight: TaskWeight;
  status: TaskStatus;
  doneDate: string | null;
  aimId: string | null;
  fixes: Fix[];
};

export type Semester = {
  id: string;
  name: string;
  start: string;
  end: string;
};

export type SetupStep = 1 | 2 | 3;

export type Book = {
  id: string;
  title: string;
  shelf: "read" | "plan";
  readOn: string | null;
  notes: { kind: MomentKind; text: string }[];
};

export type State = {
  cabinetName: string;
  aim: string;
  setupStep: SetupStep | null;
  semesters: Semester[];
  subjects: Subject[];
  slots: Slot[];
  marks: Mark[];
  aims: Aim[];
  tasks: Task[];
  books: Book[];
  dropped: string[];
  viewSemesterId: string | null;
};

export type TabId =
  | "home"
  | "today"
  | "subjects"
  | "diary"
  | "book"
  | "tasks"
  | "term";
