import {
  CALENDAR_SCHOOL_SECTIONS,
  DEFAULT_CAMPUSES,
  DEFAULT_NEW_HARGEISA_UNITS,
  DEFAULT_NO_CAMPUS,
  isSchoolLeaderRole,
  type CalendarSchoolSection,
  type CampusConfig,
  type NewHargeisaUnitConfig,
} from "../settings/defaults.ts";

export const APP_B_OBSERVATION_URL =
  "https://script.google.com/macros/s/AKfycbxYZLrb-e5QCHQQsSNAjOUijVHcUO8UiG43o_mgtq44Lv2IcdN5AQ0Gk6EhOXLOWo8/exec";

export function todayNairobiIso(now = new Date()): string {
  // Africa/Nairobi is always UTC+3 (no DST)
  return new Date(now.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
}

export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function dayOfWeekUtc(iso: string): number {
  return new Date(`${iso}T00:00:00Z`).getUTCDay();
}

export function daysBetweenIso(a: string, b: string): number {
  const msA = new Date(`${a}T00:00:00Z`).getTime();
  const msB = new Date(`${b}T00:00:00Z`).getTime();
  return Math.round((msB - msA) / 86_400_000);
}

export interface HolidayRangeInput {
  label?: string;
  start: string;
  end: string;
  /** Empty or omitted applies to all sections; otherwise canonical section names. */
  sections?: string[];
}

export interface AcademicSemesterConfig {
  id: string;
  name: string;
  start: string;
  end: string;
}

export interface AcademicYearConfig {
  id: string;
  label: string;
  semesters: AcademicSemesterConfig[];
}

export interface AcademicCalendarInput {
  term1Start?: string;
  term1End?: string;
  term2Start?: string;
  term2End?: string;
  activeTermId?: string;
  academicYears?: AcademicYearConfig[];
  holidays?: string[];
  holidayRanges?: HolidayRangeInput[];
}

export function normalizeCalendarSection(raw: string | null | undefined): CalendarSchoolSection | null {
  const s = String(raw || "").trim().toLowerCase();
  if (!s) return null;
  if (s === "kg" || s.includes("kindergarten") || s.includes("play")) return "KG";
  if (s.includes("lower") || s.includes("grade 1")) return "Lower Primary";
  if (s.includes("upper")) return "Upper Primary";
  if (s.includes("secondary") || s === "sec" || s.includes("high")) return "Secondary";
  return null;
}

export function formatCalendarSectionName(raw: string): string {
  const canon = normalizeCalendarSection(raw);
  if (canon === "KG") return "Kindergarten";
  return canon || raw;
}

export function sectionsForCampusScope(
  campusScope: string | null | undefined,
  campuses: CampusConfig[] = DEFAULT_CAMPUSES
): CalendarSchoolSection[] {
  const tokens = String(campusScope || "")
    .split(/[;,|]+/)
    .map((s) => s.trim())
    .filter((s) => Boolean(s) && s.toLowerCase() !== "all");
  if (tokens.length === 0) return [...CALENDAR_SCHOOL_SECTIONS];

  const found = new Set<CalendarSchoolSection>();
  for (const tok of tokens) {
    const tokLow = tok.toLowerCase();
    const matched = campuses.find(
      (c) =>
        c.name.toLowerCase() === tokLow ||
        (c.aliases || []).some((a) => a.toLowerCase() === tokLow)
    );
    if (matched) {
      for (const sec of matched.sections) {
        const canon = normalizeCalendarSection(sec);
        if (canon) found.add(canon);
      }
    }
  }
  return found.size > 0 ? Array.from(found) : [...CALENDAR_SCHOOL_SECTIONS];
}

export function getSectionHolidayBreakdown(
  iso: string,
  calendar?: AcademicCalendarInput,
  closedActivities: ClosedActivitySpan[] = []
): {
  closedSections: CalendarSchoolSection[];
  openSections: CalendarSchoolSection[];
  rangeLabels: string[];
} {
  const all = [...CALENDAR_SCHOOL_SECTIONS];
  if (!isWithinSemesterCalendar(iso, calendar)) {
    return { closedSections: all, openSections: [], rangeLabels: ["Semester break"] };
  }
  const holidays = calendar?.holidays || [];
  const closedAct = isClosedByWorkplanActivity(iso, closedActivities);
  if (holidays.includes(iso) || closedAct) {
    return {
      closedSections: all,
      openSections: [],
      rangeLabels: [closedAct?.label?.trim() || "School holiday"],
    };
  }

  const closedSet = new Set<CalendarSchoolSection>();
  const labels = new Set<string>();
  for (const r of calendar?.holidayRanges || []) {
    if (!r.start || !r.end || iso < r.start || iso > r.end) continue;
    const rawSecs = (r.sections || []).map(normalizeCalendarSection).filter((x): x is CalendarSchoolSection => Boolean(x));
    const secs = rawSecs.length > 0 ? rawSecs : all;
    for (const s of secs) closedSet.add(s);
    if (r.label?.trim()) labels.add(r.label.trim());
  }

  const closedSections = all.filter((s) => closedSet.has(s));
  const openSections = all.filter((s) => !closedSet.has(s));
  return {
    closedSections,
    openSections,
    rangeLabels: Array.from(labels),
  };
}

export function isHolidayDate(
  iso: string,
  holidays: string[] = [],
  holidayRanges: HolidayRangeInput[] = [],
  targetSections?: string[]
): boolean {
  if (holidays.includes(iso)) return true;
  const requiredRaw = targetSections?.length
    ? targetSections.map(normalizeCalendarSection).filter((x): x is CalendarSchoolSection => Boolean(x))
    : [...CALENDAR_SCHOOL_SECTIONS];
  const required = requiredRaw.length > 0 ? Array.from(new Set(requiredRaw)) : [...CALENDAR_SCHOOL_SECTIONS];

  const covered = new Set<CalendarSchoolSection>();
  for (const r of holidayRanges) {
    if (!r.start || !r.end || iso < r.start || iso > r.end) continue;
    const secs = (r.sections || []).map(normalizeCalendarSection).filter((x): x is CalendarSchoolSection => Boolean(x));
    if (secs.length === 0) return true;
    for (const s of secs) covered.add(s);
  }
  return required.every((s) => covered.has(s));
}

export function isWithinSemesterCalendar(iso: string, calendar?: AcademicCalendarInput): boolean {
  if (!calendar) return true;
  const rawSpans: Array<[string, string]> = [
    [(calendar.term1Start || "").trim(), (calendar.term1End || "").trim()],
    [(calendar.term2Start || "").trim(), (calendar.term2End || "").trim()],
  ];
  for (const yr of calendar.academicYears || []) {
    for (const sem of yr.semesters || []) {
      rawSpans.push([(sem.start || "").trim(), (sem.end || "").trim()]);
    }
  }
  const spans = rawSpans.filter(([s, e]) => Boolean(s || e));

  // If no semester dates are configured yet, do not block reminders unexpectedly
  if (spans.length === 0) return true;

  for (const [start, end] of spans) {
    const afterStart = !start || iso >= start;
    const beforeEnd = !end || iso <= end;
    if (afterStart && beforeEnd) return true;
  }
  return false;
}

/** ELM school days run Saturday..Wednesday (Thu=4 and Fri=5 are weekend), inside configured semester dates and outside holidays. */
export function isSchoolDay(
  iso: string,
  holidays: string[] = [],
  calendar?: AcademicCalendarInput,
  targetSections?: string[]
): boolean {
  const dow = dayOfWeekUtc(iso);
  if (dow === 4 || dow === 5) return false;
  const mergedHolidays = calendar?.holidays?.length ? calendar.holidays : holidays;
  const ranges = calendar?.holidayRanges ?? [];
  if (isHolidayDate(iso, mergedHolidays, ranges, targetSections)) return false;
  return isWithinSemesterCalendar(iso, calendar);
}

/** School week starts on Saturday (offset `(dow + 1) % 7`) and ends on Wednesday. */
export function weekStartFor(iso: string): string {
  return addDaysIso(iso, -((dayOfWeekUtc(iso) + 1) % 7));
}

export function lastWednesday(iso: string): string {
  let d = addDaysIso(iso, -1);
  while (dayOfWeekUtc(d) !== 3) {
    d = addDaysIso(d, -1);
  }
  return d;
}

export function eachDayIso(from: string, to: string, maxDays = 90): string[] {
  const out: string[] = [];
  let cur = from;
  let guard = 0;
  while (cur <= to && guard++ < maxDays) {
    out.push(cur);
    cur = addDaysIso(cur, 1);
  }
  return out;
}

export function normalizeSection(raw: string | null | undefined): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  const lower = s.toLowerCase();
  if (lower.includes("grade 1")) return "Grade 1 (Lower Primary)";
  if (lower.includes("lower")) return "Lower Primary";
  if (lower.includes("upper")) return "Upper Primary";
  if (lower.includes("secondary") || lower === "sec") return "Secondary";
  if (lower === "kg" || lower.includes("kindergarten")) return "KG";
  return s;
}

export function normalizeCampus(
  rawCampus: string | null | undefined,
  rawSection: string | null | undefined,
  campuses: CampusConfig[] = DEFAULT_CAMPUSES
): string {
  const c = String(rawCampus || "").trim();
  const rawSec = String(rawSection || "").trim().toLowerCase();
  if (!c) return DEFAULT_NO_CAMPUS;
  const lc = c.toLowerCase();
  const combined = rawSec ? `${lc}|${rawSec}` : "";

  for (const camp of campuses) {
    if (camp.name.toLowerCase() === lc) return camp.name;
    if (camp.aliases) {
      for (const alias of camp.aliases) {
        const al = alias.toLowerCase();
        if (al === lc || (combined && al === combined)) return camp.name;
        if (al.includes("|")) {
          const [aCamp, aSec] = al.split("|");
          if (lc === aCamp && rawSec.includes(aSec)) return camp.name;
        }
      }
    }
  }
  return c;
}

export function reportingUnit(
  rawCampus: string | null | undefined,
  rawSection: string | null | undefined,
  campuses: CampusConfig[] = DEFAULT_CAMPUSES,
  units: NewHargeisaUnitConfig[] = DEFAULT_NEW_HARGEISA_UNITS
): string {
  const campus = normalizeCampus(rawCampus, rawSection, campuses);
  if (campus !== "New Hargeisa Campus") return campus;
  const sec = normalizeSection(rawSection);
  const match = units.find((u) => u.sections.includes(sec));
  return match ? match.name : campus;
}

export interface WatchListObsInput {
  teacherName: string;
  observedDate: string;
  percentage: number;
  campus?: string | null;
  section?: string | null;
}

export interface WatchListRow {
  teacherName: string;
  campus: string;
  section: string;
  observationsCount: number;
  latestDate: string;
  averagePct: number;
  recentWeekAverages: Array<{ weekStart: string; avgPct: number }>;
  onWatchList: boolean;
}

/**
 * Matches Code.js L1267-1268: 3 consecutive school weeks (`daysBetween === 14`)
 * each averaging strictly below `watchMax` (default 65%).
 */
export function computeWatchList(
  obsList: WatchListObsInput[],
  watchMax = 65
): WatchListRow[] {
  const byTeacher = new Map<
    string,
    {
      teacherName: string;
      campus: string;
      section: string;
      list: WatchListObsInput[];
    }
  >();

  for (const o of obsList) {
    const name = String(o.teacherName || "").trim();
    if (!name || !o.observedDate || !Number.isFinite(o.percentage)) continue;
    const key = name.toLowerCase().replace(/\s+/g, " ");
    const cur = byTeacher.get(key) || {
      teacherName: name,
      campus: String(o.campus || "").trim() || DEFAULT_NO_CAMPUS,
      section: String(o.section || "").trim() || "",
      list: [],
    };
    cur.list.push(o);
    if (o.campus) cur.campus = String(o.campus).trim();
    if (o.section) cur.section = String(o.section).trim();
    byTeacher.set(key, cur);
  }

  const out: WatchListRow[] = [];

  for (const t of byTeacher.values()) {
    const weekBuckets = new Map<string, number[]>();
    let sum = 0;
    let latest = "";
    for (const o of t.list) {
      sum += o.percentage;
      if (o.observedDate > latest) latest = o.observedDate;
      const ws = weekStartFor(o.observedDate);
      const arr = weekBuckets.get(ws) || [];
      arr.push(o.percentage);
      weekBuckets.set(ws, arr);
    }

    const weeksSorted = Array.from(weekBuckets.keys()).sort();
    const last3 = weeksSorted.slice(-3);
    const weekAverages = weeksSorted.slice(-4).map((w) => {
      const vals = weekBuckets.get(w) || [];
      const avg = vals.reduce((s, v) => s + v, 0) / vals.length;
      return { weekStart: w, avgPct: Math.round(avg * 10) / 10 };
    });

    let onWatchList = false;
    if (last3.length === 3 && daysBetweenIso(last3[0], last3[2]) === 14) {
      onWatchList = last3.every((w) => {
        const vals = weekBuckets.get(w) || [];
        return vals.reduce((s, v) => s + v, 0) / vals.length < watchMax;
      });
    }

    out.push({
      teacherName: t.teacherName,
      campus: t.campus,
      section: t.section,
      observationsCount: t.list.length,
      latestDate: latest,
      averagePct: Math.round((sum / t.list.length) * 10) / 10,
      recentWeekAverages: weekAverages,
      onWatchList,
    });
  }

  return out.sort((a, b) => Number(b.onWatchList) - Number(a.onWatchList) || a.averagePct - b.averagePct);
}

export function computeActionOverdue(
  item: {
    status: string | null;
    createdAt: string | null;
    closedOn?: string | null;
    dueDate?: string | null;
  },
  todayIso: string,
  overdueDays = 14
): { ageDays: number; overdue: boolean } {
  const status = item.status || "Open";
  const createdIso = item.createdAt && /^\d{4}-\d{2}-\d{2}/.test(item.createdAt)
    ? item.createdAt.slice(0, 10)
    : null;
  const closedIso = item.closedOn && /^\d{4}-\d{2}-\d{2}/.test(item.closedOn)
    ? item.closedOn.slice(0, 10)
    : null;
  const dueIso = item.dueDate && /^\d{4}-\d{2}-\d{2}/.test(item.dueDate)
    ? item.dueDate.slice(0, 10)
    : null;

  const ageDays = createdIso
    ? Math.max(0, daysBetweenIso(createdIso, status === "Closed" && closedIso ? closedIso : todayIso))
    : 0;

  const overdue =
    status === "Open" && (ageDays > overdueDays || Boolean(dueIso && dueIso < todayIso));

  return { ageDays, overdue };
}

export function countWords(text: string): number {
  return String(text || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

/** Exact Luhn-12 validation matching App_A_Departmental/Code.js L5819-5835. */
export function isValidLuhn12(rawDigits: string): boolean {
  const digits = String(rawDigits || "").replace(/\D/g, "");
  if (!/^\d{12}$/.test(digits) || digits[0] === "0") return false;
  let sum = 0;
  for (let i = 11; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if ((11 - i) % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return sum % 10 === 0;
}

export function formatVerNo(digits12: string): string {
  const d = String(digits12 || "").replace(/\D/g, "");
  if (d.length !== 12) return d;
  return `${d.slice(0, 4)}-${d.slice(4, 8)}-${d.slice(8, 12)}`;
}

/** Optimal string alignment / Damerau-Levenshtein distance matching `editDist_` in Code.js. */
export function damerauEditDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (__, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

export function nearWord(a: string, b: string): boolean {
  if (a === b) return true;
  const n = Math.min(a.length, b.length);
  if (n < 4) return false;
  return damerauEditDistance(a, b) <= (n >= 6 ? 2 : 1);
}

const STOP_WORDS = new Set([
  "with", "that", "this", "from", "have", "were", "been", "they", "their", "some", "more", "very", "during", "across", "most", "into",
]);

export function tokenizeText(text: string): Set<string> {
  const words = String(text || "")
    .toLowerCase()
    .replace(/[^a-z\u0600-\u06ff\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3 && !STOP_WORDS.has(w));
  return new Set(words);
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const k of a) if (b.has(k)) inter++;
  return inter / (a.size + b.size - inter);
}

export function clusterIssues(
  items: Array<{ text: string; period: string }>
): Array<{ text: string; periods: string[]; count: number }> {
  const clusters: Array<{ text: string; tokens: Set<string>; norm: string; periods: string[]; count: number }> = [];
  for (const item of items) {
    const clean = String(item.text || "").replace(/^\[[^\]]*\]\s*/, "").trim();
    if (!clean || /^none( reported| recorded)?\.?$/i.test(clean)) continue;
    const tk = tokenizeText(clean);
    const nm = clean.toLowerCase().replace(/\s+/g, " ");
    let hit = clusters.find((c) => c.norm === nm || jaccardSimilarity(tk, c.tokens) >= 0.5);
    if (!hit) {
      hit = { text: clean, tokens: tk, norm: nm, periods: [], count: 0 };
      clusters.push(hit);
    }
    if (!hit.periods.includes(item.period)) {
      hit.periods.push(item.period);
      hit.count++;
    }
    if (clean.length > hit.text.length) hit.text = clean;
  }
  return clusters
    .map(({ text, periods, count }) => ({ text, periods, count }))
    .sort((a, b) => b.count - a.count);
}

/** Strips emails and named learners/teachers before prompts leave to Gemini (`scrubNames_`). */
export function scrubNamesForAi(text: string, names: string[] = []): string {
  let out = String(text || "").replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]");
  const sorted = [...names]
    .filter((n) => n && n.trim().length > 2)
    .sort((a, b) => b.length - a.length);
  for (const rawName of sorted) {
    const escaped = rawName.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(escaped, "gi"), "a teacher");
  }
  return out;
}

export const REPORT_DEADLINES_EAT = {
  dailyTime: "20:30",
  dailyLabel: "8:30 PM EAT (school days)",
  dailyReminderMin: 30,
  weeklyDayLabel: "Thursday",
  weeklyTime: "13:30",
  weeklyLabel: "Thursday 1:30 PM EAT",
  monthlyDayLabel: "1st of the following month",
  monthlyTime: "14:00",
  monthlyLabel: "1st of month, 2:00 PM EAT",
} as const;

export function dailyDeadlineIso(eatDate: string): string {
  return `${eatDate}T20:30:00+03:00`;
}

export function weeklyDeadlineIso(weekEndIso: string): string {
  return `${addDaysIso(weekEndIso, 1)}T13:30:00+03:00`;
}

export function monthlyDeadlineIso(monthYm: string): string {
  const [y, m] = monthYm.split("-").map(Number);
  const nextMonth = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return `${nextMonth}-01T14:00:00+03:00`;
}

export interface AdjustedTargetsResult {
  perDayTarget: number;
  weekStart: string;
  weekEnd: string;
  fullWeekDays: number;
  schoolDaysInWeek: number;
  holidaysInWeek: number;
  pausedDaysInWeek: number;
  isSchoolDayToday: boolean;
  observationsPausedToday: boolean;
  pauseReason: string | null;
  dailyTargetToday: number;
  weeklyTarget: number;
}

/**
 * Computes holiday-adjusted and workplan-paused daily and weekly observation targets.
 * A full school week (Sat..Wed) has 5 school days. Registered holidays, breaks,
 * non-semester dates, or workplan "no observations" activities reduce the weekly target
 * proportionally (e.g. a 5-day Week 1 orientation reduces weekly target to 0 while
 * leaving daily/weekly reporting active).
 */
export function computeAdjustedTargets(params: {
  dailyTarget: number;
  todayIso?: string;
  weekStart?: string;
  calendar?: AcademicCalendarInput;
  targetSections?: string[];
  activities?: ClosedActivitySpan[];
}): AdjustedTargetsResult {
  const perDayTarget = Math.max(0, Math.round(Number(params.dailyTarget || 0)));
  const todayIso = params.todayIso || todayNairobiIso();
  const weekStart = params.weekStart || weekStartFor(todayIso);
  const weekEnd = addDaysIso(weekStart, 4);
  const days = eachDayIso(weekStart, weekEnd, 7);
  const holidays = params.calendar?.holidays || [];
  const acts = params.activities || [];

  const openSchoolDays = days.filter((d) =>
    isSchoolDay(d, holidays, params.calendar, params.targetSections)
  );
  const pausedSchoolDays = openSchoolDays.filter((d) =>
    Boolean(isObservationPausedByActivity(d, acts))
  );
  const activeObsDays = openSchoolDays.length - pausedSchoolDays.length;
  const fullWeekDays = days.length || 5;
  const holidaysInWeek = Math.max(0, fullWeekDays - openSchoolDays.length);
  const isOpenToday = isSchoolDay(
    todayIso,
    holidays,
    params.calendar,
    params.targetSections
  );
  const pausedTodayAct = isOpenToday ? isObservationPausedByActivity(todayIso, acts) : null;
  const firstPausedWeekAct = pausedSchoolDays
    .map((d) => isObservationPausedByActivity(d, acts))
    .find(Boolean);
  const effectiveTodayActive = isOpenToday && !pausedTodayAct;

  return {
    perDayTarget,
    weekStart,
    weekEnd,
    fullWeekDays,
    schoolDaysInWeek: activeObsDays,
    holidaysInWeek: holidaysInWeek + pausedSchoolDays.length,
    pausedDaysInWeek: pausedSchoolDays.length,
    isSchoolDayToday: effectiveTodayActive,
    observationsPausedToday: Boolean(pausedTodayAct),
    pauseReason:
      (pausedTodayAct?.label || firstPausedWeekAct?.label || "").trim() || null,
    dailyTargetToday: effectiveTodayActive ? perDayTarget : 0,
    weeklyTarget: perDayTarget * activeObsDays,
  };
}

/**
 * Matches a record's campus/section against an account's assigned `campusScope`.
 * Empty or `"All"` never grants campus-scoped access on its own unless allowed by role.
 */
export function campusMatchesScope(
  recordCampus: string | null | undefined,
  recordSection: string | null | undefined,
  scopeCampus: string | null | undefined,
  campuses: CampusConfig[] = DEFAULT_CAMPUSES,
  newHargeisaUnits: NewHargeisaUnitConfig[] = DEFAULT_NEW_HARGEISA_UNITS
): boolean {
  const scopeTokens = String(scopeCampus || "")
    .split(/[;,|]+/)
    .map((s) => s.trim())
    .filter((s) => Boolean(s) && s.toLowerCase() !== "all");
  if (scopeTokens.length === 0) return false;

  const recRaw = String(recordCampus || "").trim();
  if (!recRaw || recRaw === DEFAULT_NO_CAMPUS) return false;

  const recCanon = normalizeCampus(recRaw, recordSection, campuses).toLowerCase();
  const recUnit = reportingUnit(recRaw, recordSection, campuses, newHargeisaUnits).toLowerCase();
  const recRawLow = recRaw.toLowerCase();

  for (const token of scopeTokens) {
    const tokLow = token.toLowerCase();
    const tokCanon = normalizeCampus(token, undefined, campuses).toLowerCase();
    if (recRawLow === tokLow || recCanon === tokLow || recCanon === tokCanon || recUnit === tokLow) {
      return true;
    }
  }
  return false;
}

export const TEACHER_REVIEW_INTERVAL_DAYS = 35; // 5 weeks

export interface TeacherReviewStatus {
  neverReviewed: boolean;
  due: boolean;
  daysSinceReview: number | null;
  daysUntilNextReview: number;
  lastReviewedAt: string | null;
  nextDueDateIso: string | null;
}

export function evaluateTeacherReviewStatus(
  lastReviewedAtIso: string | null | undefined,
  todayOrNowIso?: string
): TeacherReviewStatus {
  const clean = String(lastReviewedAtIso || "").trim();
  const todayIso = (todayOrNowIso && /^\d{4}-\d{2}-\d{2}/.test(todayOrNowIso)
    ? todayOrNowIso.slice(0, 10)
    : todayNairobiIso());

  if (!clean) {
    return {
      neverReviewed: true,
      due: true,
      daysSinceReview: null,
      daysUntilNextReview: 0,
      lastReviewedAt: null,
      nextDueDateIso: todayIso,
    };
  }

  const reviewedDateIso = clean.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reviewedDateIso)) {
    return {
      neverReviewed: true,
      due: true,
      daysSinceReview: null,
      daysUntilNextReview: 0,
      lastReviewedAt: null,
      nextDueDateIso: todayIso,
    };
  }

  const startMs = Date.parse(`${reviewedDateIso}T00:00:00Z`);
  const endMs = Date.parse(`${todayIso}T00:00:00Z`);
  const diffDays = Number.isFinite(startMs) && Number.isFinite(endMs)
    ? Math.max(0, Math.floor((endMs - startMs) / (24 * 60 * 60 * 1000)))
    : TEACHER_REVIEW_INTERVAL_DAYS;
  const nextDueDateIso = addDaysIso(reviewedDateIso, TEACHER_REVIEW_INTERVAL_DAYS);
  const due = diffDays >= TEACHER_REVIEW_INTERVAL_DAYS;

  return {
    neverReviewed: false,
    due,
    daysSinceReview: diffDays,
    daysUntilNextReview: Math.max(0, TEACHER_REVIEW_INTERVAL_DAYS - diffDays),
    lastReviewedAt: clean,
    nextDueDateIso,
  };
}

export const TEACHING_TRACKS = ["English", "Arabic", "Somali"] as const;
export type TeachingTrack = (typeof TEACHING_TRACKS)[number];

export function normalizeTeachingTrack(raw: string | null | undefined): TeachingTrack | null {
  const s = String(raw || "").trim().toLowerCase();
  if (!s) return null;
  if (s === "english" || s === "english medium" || s === "eng") return "English";
  if (s === "arabic" || s === "arabic language" || s === "tafsir" || s === "quran") return "Arabic";
  if (s === "somali" || s === "somali language") return "Somali";
  return null;
}

export function teachingTrackLabel(track: TeachingTrack | null | undefined): string {
  if (track === "English") return "English Medium";
  if (track === "Arabic") return "Arabic";
  if (track === "Somali") return "Somali";
  return "Unassigned";
}

const ARABIC_SUBJECT_RE =
  /\b(arabic|arab|tafsir|tafseer|quran|qur['’]?an|tajweed|tajwid|hifz)\b/i;
const ARABIC_SCRIPT_RE = /[\u0600-\u06FF]/;
const SOMALI_SUBJECT_RE = /\b(somali|af[\s-]?somali|af[\s-]?soomaali|soomaali)\b/i;

/**
 * Classifies a single past observation into Arabic (Arabic Language/Tafsir/Quran),
 * Somali (Somali Language), or English Medium. Subject/lesson keywords take
 * precedence so cross-section visits do not mislabel a teacher; observer track acts
 * as fallback when subject is blank or ambiguous.
 */
export function inferTeachingTrackFromObservation(input: {
  subject?: string | null;
  lessonTitle?: string | null;
  observerSection?: string | null;
  observerTitle?: string | null;
}): TeachingTrack | null {
  const text = `${input.subject || ""} ${input.lessonTitle || ""}`.replace(/\s+/g, " ").trim();
  if (text) {
    if (ARABIC_SUBJECT_RE.test(text) || ARABIC_SCRIPT_RE.test(text)) return "Arabic";
    if (SOMALI_SUBJECT_RE.test(text)) return "Somali";
  }

  const obsTrack = normalizeTeachingTrack(input.observerSection);
  if (obsTrack === "Arabic" || obsTrack === "Somali") return obsTrack;
  const obsTitleLow = String(input.observerTitle || "").toLowerCase();
  if (obsTitleLow.includes("arabic")) return "Arabic";
  if (obsTitleLow.includes("somali")) return "Somali";
  if (obsTrack === "English") return "English";
  if (obsTitleLow.includes("principal") || obsTitleLow.includes("head")) return "English";

  return text ? "English" : null;
}

/**
 * Resolves a teacher's inferred track across all of their historical observations.
 * Majority vote across matched observations; ties break in favor of the latest record.
 */
export function resolveObservedTeacherTrack(
  obsList: Array<{
    subject?: string | null;
    lessonTitle?: string | null;
    observerName?: string | null;
    observerTitle?: string | null;
    observedDate?: string | null;
  }>,
  observerSectionByName?: Map<string, string>
): { track: TeachingTrack | null; subjectsSample: string[] } {
  if (obsList.length === 0) return { track: null, subjectsSample: [] };

  const counts: Record<TeachingTrack, number> = { English: 0, Arabic: 0, Somali: 0 };
  const subjects: string[] = [];
  const seenSubjects = new Set<string>();
  let latestTrack: TeachingTrack | null = null;
  let latestDate = "";

  for (const o of obsList) {
    const subj = String(o.subject || "").trim();
    if (subj && !seenSubjects.has(subj.toLowerCase())) {
      seenSubjects.add(subj.toLowerCase());
      subjects.push(subj);
    }
    const obsKey = String(o.observerName || "").trim().toLowerCase();
    const observerSection = obsKey ? observerSectionByName?.get(obsKey) : undefined;
    const t = inferTeachingTrackFromObservation({
      subject: o.subject,
      lessonTitle: o.lessonTitle,
      observerSection,
      observerTitle: o.observerTitle,
    });
    if (!t) continue;
    counts[t] += 1;
    const d = String(o.observedDate || "");
    if (!latestTrack || d >= latestDate) {
      latestDate = d;
      latestTrack = t;
    }
  }

  const bestScore = Math.max(counts.English, counts.Arabic, counts.Somali);
  if (bestScore === 0) return { track: null, subjectsSample: subjects.slice(0, 3) };

  const winners = TEACHING_TRACKS.filter((t) => counts[t] === bestScore);
  const track =
    winners.length === 1
      ? winners[0]
      : latestTrack && winners.includes(latestTrack)
        ? latestTrack
        : winners[0];

  return { track, subjectsSample: subjects.slice(0, 3) };
}

/**
 * Returns the teaching track that a user is responsible for observing, or null
 * when the user oversees all tracks (HOD, Education Manager, Data Analyst).
 */
export function requiredTrackForUser(user: {
  role: string;
  section?: string | null;
}): TeachingTrack | null {
  if (isSchoolLeaderRole(user.role)) return "English";
  if (user.role === "QUASO") return normalizeTeachingTrack(user.section);
  return null;
}

/**
 * Historical section and title metadata for departed QA team members whose
 * observations remain in the analytics archive even when they are not active next semester.
 */
export const HISTORICAL_OBSERVER_SECTIONS: Record<string, TeachingTrack> = {
  "hassan opio": "Arabic",
};

export const HISTORICAL_OBSERVER_TITLES: Record<string, string> = {
  "hassan opio": "Head of Arabic (Former)",
};

export function resolveHistoricalObserverSection(
  observerName: string | null | undefined,
  observerTitle?: string | null
): TeachingTrack | null {
  const key = String(observerName || "").replace(/\s+/g, " ").trim().toLowerCase();
  if (key && HISTORICAL_OBSERVER_SECTIONS[key]) {
    return HISTORICAL_OBSERVER_SECTIONS[key];
  }
  const titleLow = String(observerTitle || "").trim().toLowerCase();
  if (titleLow.includes("arabic")) return "Arabic";
  if (titleLow.includes("somali")) return "Somali";
  if (titleLow.includes("english")) return "English";
  return null;
}

export interface ClosedActivitySpan {
  startDate: string;
  endDate: string;
  activityType: string;
  label?: string | null;
}

export interface SchoolClosureStatus {
  isClosed: boolean;
  isPartial?: boolean;
  kind: "outside_semester" | "holiday" | null;
  label: string | null;
  title: string;
  detail: string;
  reopensOn: string | null;
  closedSections?: string[];
  openSections?: string[];
}

export function isClosedByWorkplanActivity(
  iso: string,
  closedActivities: ClosedActivitySpan[] = []
): ClosedActivitySpan | null {
  for (const a of closedActivities) {
    if (
      a.activityType === "closed" &&
      a.startDate &&
      a.endDate &&
      iso >= a.startDate &&
      iso <= a.endDate
    ) {
      return a;
    }
  }
  return null;
}

export function isObservationPausedByActivity(
  iso: string,
  activities: ClosedActivitySpan[] = []
): ClosedActivitySpan | null {
  for (const a of activities) {
    if (
      (a.activityType === "closed" ||
        a.activityType === "no_obs_campus" ||
        a.activityType === "no_obs_office") &&
      a.startDate &&
      a.endDate &&
      iso >= a.startDate &&
      iso <= a.endDate
    ) {
      return a;
    }
  }
  return null;
}

export function isActiveSchoolDay(
  iso: string,
  calendar?: AcademicCalendarInput,
  closedActivities: ClosedActivitySpan[] = [],
  targetSections?: string[]
): boolean {
  if (!isSchoolDay(iso, calendar?.holidays || [], calendar, targetSections)) return false;
  return !isClosedByWorkplanActivity(iso, closedActivities);
}

export function countActiveSchoolDaysInMonth(
  monthYm: string,
  calendar?: AcademicCalendarInput,
  closedActivities: ClosedActivitySpan[] = [],
  targetSections?: string[]
): number {
  const [y, m] = monthYm.split("-").map(Number);
  if (!y || !m) return 0;
  const nextYm = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  const lastDay = addDaysIso(`${nextYm}-01`, -1);
  return eachDayIso(`${monthYm}-01`, lastDay, 35).filter((d) =>
    isActiveSchoolDay(d, calendar, closedActivities, targetSections)
  ).length;
}

function findNextSchoolOpenDate(
  afterIso: string,
  calendar?: AcademicCalendarInput,
  closedActivities: ClosedActivitySpan[] = [],
  targetSections?: string[]
): string | null {
  for (let i = 1; i <= 120; i += 1) {
    const candidate = addDaysIso(afterIso, i);
    if (isActiveSchoolDay(candidate, calendar, closedActivities, targetSections)) {
      return candidate;
    }
  }
  const upcomingStarts = [
    (calendar?.term1Start || "").trim(),
    (calendar?.term2Start || "").trim(),
    ...(calendar?.academicYears || []).flatMap((y) =>
      (y.semesters || []).map((s) => (s.start || "").trim())
    ),
  ]
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d > afterIso)
    .sort();
  return upcomingStarts[0] || null;
}

export function evaluateSchoolClosureStatus(params: {
  dateIso?: string;
  calendar?: AcademicCalendarInput;
  closedActivities?: ClosedActivitySpan[];
  targetSections?: string[];
}): SchoolClosureStatus {
  const dateIso = params.dateIso || todayNairobiIso();
  const cal = params.calendar;
  const closedActs = params.closedActivities || [];
  const scopeRaw = params.targetSections?.length
    ? params.targetSections.map(normalizeCalendarSection).filter((x): x is CalendarSchoolSection => Boolean(x))
    : [...CALENDAR_SCHOOL_SECTIONS];
  const scopeSections = scopeRaw.length > 0 ? Array.from(new Set(scopeRaw)) : [...CALENDAR_SCHOOL_SECTIONS];

  const inSemester = isWithinSemesterCalendar(dateIso, cal);
  if (!inSemester) {
    return {
      isClosed: true,
      isPartial: false,
      kind: "outside_semester",
      label: "Semester break",
      title: "Schools are currently closed (outside semester dates)",
      detail: "",
      reopensOn: findNextSchoolOpenDate(dateIso, cal, closedActs, scopeSections),
      closedSections: scopeSections.map(formatCalendarSectionName),
      openSections: [],
    };
  }

  const singleHoliday = (cal?.holidays || []).includes(dateIso);
  const closedAct = isClosedByWorkplanActivity(dateIso, closedActs);
  if (singleHoliday || closedAct) {
    const rawLabel = (closedAct?.label || "").trim() || "School holiday";
    return {
      isClosed: true,
      isPartial: false,
      kind: "holiday",
      label: rawLabel,
      title: `Schools closed — ${rawLabel}`,
      detail: "",
      reopensOn: findNextSchoolOpenDate(dateIso, cal, closedActs, scopeSections),
      closedSections: scopeSections.map(formatCalendarSectionName),
      openSections: [],
    };
  }

  const breakdown = getSectionHolidayBreakdown(dateIso, cal, closedActs);
  const closedInScope = scopeSections.filter((s) => breakdown.closedSections.includes(s));
  const openInScope = scopeSections.filter((s) => !breakdown.closedSections.includes(s));
  const rangeLabel = breakdown.rangeLabels.join(" · ") || "School holiday";

  if (closedInScope.length > 0 && openInScope.length === 0) {
    return {
      isClosed: true,
      isPartial: false,
      kind: "holiday",
      label: rangeLabel,
      title: `Schools closed — ${rangeLabel}`,
      detail: "",
      reopensOn: findNextSchoolOpenDate(dateIso, cal, closedActs, scopeSections),
      closedSections: closedInScope.map(formatCalendarSectionName),
      openSections: [],
    };
  }

  if (closedInScope.length > 0 && openInScope.length > 0) {
    return {
      isClosed: false,
      isPartial: true,
      kind: "holiday",
      label: rangeLabel,
      title: `Section holiday — ${rangeLabel}`,
      detail: "",
      reopensOn: findNextSchoolOpenDate(dateIso, cal, closedActs, closedInScope),
      closedSections: closedInScope.map(formatCalendarSectionName),
      openSections: openInScope.map(formatCalendarSectionName),
    };
  }

  return {
    isClosed: false,
    isPartial: false,
    kind: null,
    label: null,
    title: "",
    detail: "",
    reopensOn: null,
    closedSections: [],
    openSections: scopeSections.map(formatCalendarSectionName),
  };
}
