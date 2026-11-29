import raw from "../data/timetable.json" with { type: "json" };
import hecScheduleData from "../data/hec-competency-schedule.json" with { type: "json" };
import { getActiveArrangedMakeupClasses, getArrangedMakeupClasses, toClassEntry } from "./makeup-classes.ts";
import { getFacultyEmail } from "./faculty.ts";
import { CAMPUS_TIME_ZONE } from "./campus.ts";

const campusPartsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: CAMPUS_TIME_ZONE,
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function campusParts(date: Date) {
  const parts = campusPartsFormatter.formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "";
  return {
    weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(part("weekday")),
    hour: Number(part("hour")),
    minute: Number(part("minute")),
  };
}

export function getCampusMinutes(date: Date | null = new Date()) {
  const target = date || new Date();
  const { weekday, hour, minute } = campusParts(target);
  const minutes = hour * 60 + minute;
  const dayIndex = weekday >= 1 && weekday <= 5 ? weekday - 1 : null;
  return { weekday, dayIndex, hour, minute, minutes };
}

export const batches: string[] = [...raw.b];
export const rooms: string[] = [...raw.r];
export const teachers: string[] = [...raw.t];
export const HEC_SUBJECT_NAME = "HEC Competency Test";
export const subjects: string[] = [...raw.s];
if (!subjects.includes(HEC_SUBJECT_NAME)) {
  subjects.push(HEC_SUBJECT_NAME);
}
export const HEC_SUBJECT_INDEX = subjects.indexOf(HEC_SUBJECT_NAME);

export type ClassEntry = {
  day: number;
  slot: number;
  batch: number;
  room: number;
  teacher: number;
  subject: number;
  repeater: boolean;
  isMakeup?: boolean;
  makeupId?: string;
  makeupNote?: string;
  isHecTest?: boolean;
  hecTitle?: string;
  hecBatch?: string;
};

export const entries: ClassEntry[] = raw.e.map(
  ([day, slot, batch, room, teacher, subject, repeater]) => ({
    day,
    slot,
    batch,
    room,
    teacher,
    subject,
    repeater: repeater === 1,
  }),
);

export let activeVersionTitle = "Fall-2026-V1";

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] as const;
export const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri"] as const;

export const SLOTS = [
  { label: "L1", start: "8:30", end: "10:00", from: 8 * 60 + 30, to: 10 * 60 },
  { label: "L2", start: "10:00", end: "11:30", from: 10 * 60, to: 11 * 60 + 30 },
  { label: "L3", start: "11:30", end: "1:15", from: 11 * 60 + 30, to: 13 * 60 + 15 },
  { label: "L4", start: "1:35", end: "3:00", from: 13 * 60 + 35, to: 15 * 60 },
  { label: "L5", start: "3:00", end: "4:30", from: 15 * 60, to: 16 * 60 + 30 },
] as const;

export const WEEK_CELLS = DAYS.length * SLOTS.length;

export type RoomGroup = "Lecture halls" | "Classrooms" | "Lecture theatres" | "Labs";

export const ROOM_GROUPS: RoomGroup[] = ["Lecture halls", "Classrooms", "Lecture theatres", "Labs"];

export function roomGroup(name: string): RoomGroup {
  if (name.startsWith("LH")) return "Lecture halls";
  if (name.startsWith("CR")) return "Classrooms";
  if (name.startsWith("LT")) return "Lecture theatres";
  return "Labs";
}

export function programOf(batch: string): string {
  return batch.replace(/-[IVX]+$/, "");
}

export const programs: string[] = [];
{
  const seen = new Set<string>();
  for (const batch of batches) {
    const program = programOf(batch);
    if (!seen.has(program)) {
      seen.add(program);
      programs.push(program);
    }
  }
}

export function timeLabel(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"}`;
}

export function rangeLabel(slot: number): string {
  const item = SLOTS[slot];
  if (!item) return "";
  return `${timeLabel(item.from)}–${timeLabel(item.to)}`;
}

export function spanLabel(start: number, end: number): string {
  const a = SLOTS[start];
  const b = SLOTS[end];
  if (!a || !b) return "";
  return `${timeLabel(a.from)}–${timeLabel(b.to)}`;
}

export type Phase = "loading" | "weekend" | "before" | "live" | "break" | "after";

export type ClockInfo = {
  phase: Phase;
  dayIndex: number | null;
  liveSlot: number | null;
  focusDay: number;
  focusSlot: number;
  headline: string;
  detail: string;
};

export function readClock(date: Date | null): ClockInfo {
  if (!date) {
    return {
      phase: "loading",
      dayIndex: null,
      liveSlot: null,
      focusDay: 0,
      focusSlot: 0,
      headline: "Attock Campus",
      detail: "Timetable in force from 5 October 2026.",
    };
  }

  const { weekday, hour, minute } = campusParts(date);
  const minutes = hour * 60 + minute;

  if (weekday === 0 || weekday === 6) {
    return {
      phase: "weekend",
      dayIndex: null,
      liveSlot: null,
      focusDay: 0,
      focusSlot: 0,
      headline: "Campus is quiet",
      detail: "It’s the weekend. Monday’s first lecture starts at 8:30.",
    };
  }

  const dayIndex = weekday - 1;
  const live = SLOTS.findIndex((slot) => minutes >= slot.from && minutes < slot.to);
  if (live >= 0) {
    const left = SLOTS[live].to - minutes;
    return {
      phase: "live",
      dayIndex,
      liveSlot: live,
      focusDay: dayIndex,
      focusSlot: live,
      headline: `${SLOTS[live].label} is underway`,
      detail: `${rangeLabel(live)} · ${left} minute${left === 1 ? "" : "s"} left`,
    };
  }

  if (minutes < SLOTS[0].from) {
    const until = SLOTS[0].from - minutes;
    return {
      phase: "before",
      dayIndex,
      liveSlot: null,
      focusDay: dayIndex,
      focusSlot: 0,
      headline: "Before the first lecture",
      detail: `L1 starts at 8:30 AM, in ${until} minute${until === 1 ? "" : "s"}.`,
    };
  }

  if (minutes >= SLOTS[SLOTS.length - 1].to) {
    return {
      phase: "after",
      dayIndex,
      liveSlot: null,
      focusDay: dayIndex,
      focusSlot: SLOTS.length - 1,
      headline: "Teaching is done for today",
      detail: "The last lecture ended at 4:30 PM.",
    };
  }

  const next = SLOTS.findIndex((slot) => minutes < slot.from);
  const until = next >= 0 ? SLOTS[next].from - minutes : 0;
  return {
    phase: "break",
    dayIndex,
    liveSlot: null,
    focusDay: dayIndex,
    focusSlot: next >= 0 ? next : SLOTS.length - 1,
    headline: "Break between lectures",
    detail:
      next >= 0
        ? `${SLOTS[next].label} starts at ${timeLabel(SLOTS[next].from)}, in ${until} minute${until === 1 ? "" : "s"}.`
        : "",
  };
}

export function greeting(date: Date | null): string {
  if (!date) return "COMSATS University Islamabad · Attock Campus";
  const { hour } = campusParts(date);
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const when = date.toLocaleDateString("en-GB", {
    timeZone: CAMPUS_TIME_ZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return `${hello}. ${when}.`;
}

export function clockFace(date: Date | null): string {
  if (!date) return "–:–";
  return date.toLocaleTimeString("en-PK", {
    timeZone: CAMPUS_TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

const byBatch: ClassEntry[][] = [];
const byTeacher: ClassEntry[][] = [];
const byRoom: ClassEntry[][] = [];
const bySubject: ClassEntry[][] = [];
const byCell = new Map<string, ClassEntry[]>();

export function refreshScheduleDerivedData() {
  programs.length = 0;
  const seen = new Set<string>();
  for (const batch of batches) {
    const program = programOf(batch);
    if (!seen.has(program)) {
      seen.add(program);
      programs.push(program);
    }
  }

  byBatch.length = 0;
  for (let i = 0; i < batches.length; i++) byBatch.push([]);

  byTeacher.length = 0;
  for (let i = 0; i < teachers.length; i++) byTeacher.push([]);

  byRoom.length = 0;
  for (let i = 0; i < rooms.length; i++) byRoom.push([]);

  bySubject.length = 0;
  for (let i = 0; i < subjects.length; i++) bySubject.push([]);

  byCell.clear();

  for (const entry of entries) {
    if (byBatch[entry.batch]) byBatch[entry.batch].push(entry);
    if (entry.teacher >= 0 && byTeacher[entry.teacher]) byTeacher[entry.teacher].push(entry);
    if (entry.room >= 0 && byRoom[entry.room]) byRoom[entry.room].push(entry);
    if (bySubject[entry.subject]) bySubject[entry.subject].push(entry);

    const key = `${entry.day}|${entry.slot}`;
    const list = byCell.get(key);
    if (list) list.push(entry);
    else byCell.set(key, [entry]);
  }
}

// Initial calculation
refreshScheduleDerivedData();

/**
 * Dynamically updates the in-memory timetable and recalculates all derived states
 */
export function setActiveTimetable(
  data: { b: string[]; r: string[]; t: string[]; s: string[]; e: number[][] },
  versionName?: string,
) {
  if (!data || !data.b || !data.r || !data.t || !data.s || !data.e) return;

  batches.length = 0;
  batches.push(...data.b);

  rooms.length = 0;
  rooms.push(...data.r);

  teachers.length = 0;
  teachers.push(...data.t);

  subjects.length = 0;
  subjects.push(...data.s);
  if (!subjects.includes(HEC_SUBJECT_NAME)) {
    subjects.push(HEC_SUBJECT_NAME);
  }

  entries.length = 0;
  for (const [day, slot, batch, room, teacher, subject, repeater] of data.e) {
    entries.push({
      day,
      slot,
      batch,
      room,
      teacher,
      subject,
      repeater: repeater === 1,
    });
  }

  if (versionName) {
    activeVersionTitle = versionName;
  }

  refreshScheduleDerivedData();

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem("cui_active_timetable_v1", JSON.stringify(data));
      if (versionName) {
        localStorage.setItem("cui_active_timetable_version_v1", versionName);
      }
    } catch {
      // safe fallback
    }
    window.dispatchEvent(
      new CustomEvent("cui:timetable-updated", { detail: { versionName: activeVersionTitle } }),
    );
  }
}

// Hydrate from localStorage on client boot if available
if (typeof window !== "undefined") {
  try {
    const cached = localStorage.getItem("cui_active_timetable_v1");
    const cachedVer = localStorage.getItem("cui_active_timetable_version_v1");
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && parsed.b && parsed.r && parsed.t && parsed.s && parsed.e) {
        setActiveTimetable(parsed, cachedVer || undefined);
      }
    }
  } catch {
    // fallback to static
  }
}

/**
 * Returns whether the official HEC Undergraduate Competency Test schedule is currently active.
 */
export function isHecScheduleActive(now?: Date | null): boolean {
  if (!hecScheduleData || (hecScheduleData as { active?: boolean }).active === false) return false;
  try {
    const current = now ?? new Date();
    const expireTime = new Date((hecScheduleData as { expirationIso: string }).expirationIso).getTime();
    return current.getTime() <= expireTime;
  } catch {
    return true;
  }
}

/**
 * Generates synthetic ClassEntry objects for weekly HEC Competency Tests.
 * Tests are held:
 * - Tuesdays Slot 1 (10:00 - 11:30 AM): CS-7 in Lab 2 (Dr. Fahad) & Lab 4 (Mr. Waseem)
 * - Wednesdays Slot 2 (11:30 AM - 1:15 PM): AI-7 in Lab 3 (Mr. Umar Zia)
 * - Thursdays Slot 2 (11:30 AM - 1:15 PM): SE-7 in Lab 3 (Dr. Noor Muhammad & Ms. Munazza)
 */
export function getHecClassEntries(now?: Date | null): ClassEntry[] {
  if (!isHecScheduleActive(now)) return [];

  const csBatch = batches.indexOf("BS(CS)-VII") >= 0 ? batches.indexOf("BS(CS)-VII") : 33;
  const aiBatch = batches.indexOf("BS(AI)-VII") >= 0 ? batches.indexOf("BS(AI)-VII") : 11;
  const seBatch = batches.indexOf("BS(SE)-VII") >= 0 ? batches.indexOf("BS(SE)-VII") : 54;

  const lab2 = rooms.indexOf("CS C.Lab 2") >= 0 ? rooms.indexOf("CS C.Lab 2") : 9;
  const lab3 = rooms.indexOf("CS C.Lab 3") >= 0 ? rooms.indexOf("CS C.Lab 3") : 10;
  const lab4 = rooms.indexOf("CS C.Lab 4") >= 0 ? rooms.indexOf("CS C.Lab 4") : 11;

  const fahad = teachers.findIndex((t) => t.includes("Fahad")) >= 0 ? teachers.findIndex((t) => t.includes("Fahad")) : 12;
  const waseem = teachers.findIndex((t) => t.includes("Waseem")) >= 0 ? teachers.findIndex((t) => t.includes("Waseem")) : 70;
  const umar = teachers.findIndex((t) => t.includes("Umar")) >= 0 ? teachers.findIndex((t) => t.includes("Umar")) : 78;
  const noor = teachers.findIndex((t) => t.includes("Noor")) >= 0 ? teachers.findIndex((t) => t.includes("Noor")) : 37;

  let subjIdx = subjects.indexOf(HEC_SUBJECT_NAME);
  if (subjIdx < 0) subjIdx = HEC_SUBJECT_INDEX;

  return [
    // Tuesday Slot 1 (10:00 - 11:30 AM): CS-7 in Lab 2 & Lab 4
    {
      day: 1,
      slot: 1,
      batch: csBatch,
      room: lab2,
      teacher: fahad,
      subject: subjIdx,
      repeater: false,
      isHecTest: true,
      hecTitle: "HEC Competency Test (CS-7)",
      hecBatch: "CS-7",
    },
    {
      day: 1,
      slot: 1,
      batch: csBatch,
      room: lab4,
      teacher: waseem,
      subject: subjIdx,
      repeater: false,
      isHecTest: true,
      hecTitle: "HEC Competency Test (CS-7)",
      hecBatch: "CS-7",
    },
    // Wednesday Slot 2 (11:30 AM - 1:15 PM): AI-7 in Lab 3
    {
      day: 2,
      slot: 2,
      batch: aiBatch,
      room: lab3,
      teacher: umar,
      subject: subjIdx,
      repeater: false,
      isHecTest: true,
      hecTitle: "HEC Competency Test (AI-7)",
      hecBatch: "AI-7",
    },
    // Thursday Slot 2 (11:30 AM - 1:15 PM): SE-7 in Lab 3
    {
      day: 3,
      slot: 2,
      batch: seBatch,
      room: lab3,
      teacher: noor,
      subject: subjIdx,
      repeater: false,
      isHecTest: true,
      hecTitle: "HEC Competency Test (SE-7)",
      hecBatch: "SE-7",
    },
  ];
}

export function getAllEntries(): ClassEntry[] {
  const makeup = getActiveArrangedMakeupClasses().map(toClassEntry);
  const hec = getHecClassEntries();
  const extra = [...makeup, ...hec];
  return extra.length > 0 ? [...entries, ...extra] : entries;
}

export function at(day: number, slot: number): ClassEntry[] {
  const base = byCell.get(`${day}|${slot}`) ?? [];
  const makeup = getActiveArrangedMakeupClasses()
    .filter((m) => m.day === day && m.slot === slot)
    .map(toClassEntry);
  const hec = getHecClassEntries().filter((h) => h.day === day && h.slot === slot);
  const extra = [...makeup, ...hec];
  return extra.length > 0 ? [...base, ...extra] : base;
}

export function forBatch(id: number): ClassEntry[] {
  const base = byBatch[id] ?? [];
  const makeup = getActiveArrangedMakeupClasses()
    .filter((m) => m.batch === id)
    .map(toClassEntry);
  const hec = getHecClassEntries().filter((h) => h.batch === id);
  const extra = [...makeup, ...hec];
  return extra.length > 0 ? [...base, ...extra] : base;
}

export function forTeacher(id: number): ClassEntry[] {
  const base = byTeacher[id] ?? [];
  const makeup = getActiveArrangedMakeupClasses()
    .filter((m) => m.teacher === id)
    .map(toClassEntry);
  const hec = getHecClassEntries().filter((h) => h.teacher === id);
  const extra = [...makeup, ...hec];
  return extra.length > 0 ? [...base, ...extra] : base;
}

export function forRoom(id: number): ClassEntry[] {
  const base = byRoom[id] ?? [];
  const makeup = getActiveArrangedMakeupClasses()
    .filter((m) => m.room === id)
    .map(toClassEntry);
  const hec = getHecClassEntries().filter((h) => h.room === id);
  const extra = [...makeup, ...hec];
  return extra.length > 0 ? [...base, ...extra] : base;
}

export function forSubject(id: number): ClassEntry[] {
  const base = bySubject[id] ?? [];
  const makeup = getActiveArrangedMakeupClasses()
    .filter((m) => m.subject === id)
    .map(toClassEntry);
  const hec = getHecClassEntries().filter((h) => h.subject === id);
  const extra = [...makeup, ...hec];
  return extra.length > 0 ? [...base, ...extra] : base;
}

export function groupBySlot(list: ClassEntry[], day: number, slot: number): ClassEntry[] {
  return list.filter((entry) => entry.day === day && entry.slot === slot);
}

export type Block = {
  start: number;
  end: number;
  entry: ClassEntry;
};

export function blocksFor(list: ClassEntry[], day: number): Block[] {
  const rows = list
    .filter((entry) => entry.day === day)
    .slice()
    .sort((a, b) => a.slot - b.slot || a.subject - b.subject || a.room - b.room);
  const blocks: Block[] = [];
  const lastBySession = new Map<string, Block>();
  for (const entry of rows) {
    const key = `${entry.batch}|${entry.room}|${entry.teacher}|${entry.subject}|${entry.repeater}`;
    const prev = lastBySession.get(key);
    if (
      prev &&
      prev.end === entry.slot - 1 &&
      SLOTS[prev.end].to === SLOTS[entry.slot].from &&
      prev.entry.batch === entry.batch &&
      prev.entry.room === entry.room &&
      prev.entry.teacher === entry.teacher &&
      prev.entry.subject === entry.subject &&
      prev.entry.repeater === entry.repeater
    ) {
      prev.end = entry.slot;
    } else {
      const block = { start: entry.slot, end: entry.slot, entry };
      blocks.push(block);
      lastBySession.set(key, block);
    }
  }
  return blocks.sort((a, b) => a.start - b.start || a.entry.subject - b.entry.subject);
}

function uniqueSlots(list: ClassEntry[]): number {
  const seen = new Set<string>();
  for (const entry of list) seen.add(`${entry.day}|${entry.slot}`);
  return seen.size;
}

export function teachingLoad(teacherId: number): number {
  return uniqueSlots(forTeacher(teacherId));
}

export function teachingHours(teacherId: number): number {
  const cells = new Map(
    forTeacher(teacherId).map((entry) => [`${entry.day}|${entry.slot}`, entry.slot]),
  );
  const minutes = [...cells.values()].reduce(
    (total, slot) => total + SLOTS[slot].to - SLOTS[slot].from,
    0,
  );
  return Math.round((minutes / 60) * 10) / 10;
}

export function roomLoad(roomId: number): number {
  return uniqueSlots(forRoom(roomId));
}

export function batchLoad(batchId: number): number {
  return uniqueSlots(forBatch(batchId));
}

export function isFree(list: ClassEntry[], day: number, slot: number, span: 1 | 2): boolean {
  const last = Math.min(SLOTS.length, slot + span);
  for (let cursor = slot; cursor < last; cursor += 1) {
    if (list.some((entry) => entry.day === day && entry.slot === cursor)) return false;
  }
  return true;
}

export type CatalogHit = { id: number; label: string };

export function searchCatalog(query: string): {
  batches: CatalogHit[];
  teachers: CatalogHit[];
  rooms: CatalogHit[];
  subjects: CatalogHit[];
} {
  const needle = query.trim().toLowerCase();
  const empty = { batches: [], teachers: [], rooms: [], subjects: [] };
  if (needle.length < 1) return empty;

  const take = (labels: readonly string[]): CatalogHit[] => {
    const hits: CatalogHit[] = [];
    for (let id = 0; id < labels.length; id += 1) {
      if (labels[id].toLowerCase().includes(needle)) {
        hits.push({ id, label: labels[id] });
      }
    }
    return hits;
  };

  const takeTeachers = (): CatalogHit[] => {
    const hits: CatalogHit[] = [];
    for (let id = 0; id < teachers.length; id += 1) {
      const label = teachers[id];
      const email = getFacultyEmail(id, label);
      if (
        label.toLowerCase().includes(needle) ||
        (email && email.toLowerCase().includes(needle))
      ) {
        hits.push({ id, label });
      }
    }
    return hits;
  };

  return {
    batches: take(batches),
    teachers: takeTeachers(),
    rooms: take(rooms),
    subjects: take(subjects),
  };
}

export function summarize(list: ClassEntry[]): string {
  const parts = list.slice(0, 2).map((entry) => {
    if (entry.isHecTest && entry.hecTitle) {
      const who = entry.teacher >= 0 ? teachers[entry.teacher] : "";
      return `${entry.hecTitle} (${batches[entry.batch] || entry.hecBatch}${who ? ` · ${who}` : ""})`;
    }
    const bits = [batches[entry.batch]];
    if (entry.teacher >= 0) bits.push(teachers[entry.teacher]);
    return bits.join(" · ");
  });
  if (list.length > 2) parts.push(`+${list.length - 2} more`);
  return parts.join(" | ");
}

export function formatSchedule(title: string, list: ClassEntry[]): string {
  const lines = [
    title,
    "COMSATS University Islamabad, Attock Campus",
    "Timetable w.e.f. 5 Oct 2026",
    "",
  ];
  for (let day = 0; day < DAYS.length; day += 1) {
    lines.push(DAYS[day]);
    const blocks = blocksFor(list, day);
    if (blocks.length === 0) lines.push("  Nothing scheduled");
    for (const block of blocks) {
      const entry = block.entry;
      const who = entry.teacher >= 0 ? teachers[entry.teacher] : "Faculty not listed";
      const room = entry.room >= 0 ? rooms[entry.room] : "Room not listed";
      const flag = entry.repeater ? " (repeater)" : "";
      const subj = entry.isHecTest && entry.hecTitle ? entry.hecTitle : subjects[entry.subject];
      lines.push(
        `  ${spanLabel(block.start, block.end)}  ${subj}${flag} · ${who} · ${room}`,
      );
    }
    lines.push("");
  }
  return lines.join("\n").trim();
}

export type FreeCell = { day: number; slot: number };

export function mutualFree(left: ClassEntry[], right: ClassEntry[]): FreeCell[] {
  const cells: FreeCell[] = [];
  for (let day = 0; day < DAYS.length; day += 1) {
    for (let slot = 0; slot < SLOTS.length; slot += 1) {
      const leftBusy = left.some((entry) => entry.day === day && entry.slot === slot);
      const rightBusy = right.some((entry) => entry.day === day && entry.slot === slot);
      if (!leftBusy && !rightBusy) cells.push({ day, slot });
    }
  }
  return cells;
}

export function cellMap(list: ClassEntry[]): Map<string, ClassEntry[]> {
  const map = new Map<string, ClassEntry[]>();
  for (const entry of list) {
    const key = `${entry.day}|${entry.slot}`;
    const bucket = map.get(key);
    if (bucket) bucket.push(entry);
    else map.set(key, [entry]);
  }
  return map;
}

export function batchesInProgram(program: string): number[] {
  const ids: number[] = [];
  batches.forEach((label, id) => {
    if (program === "All" || programOf(label) === program) ids.push(id);
  });
  return ids;
}
