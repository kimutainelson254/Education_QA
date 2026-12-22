import { HISTORICAL_OBSERVER_SECTIONS } from "../qa/rules.ts";
import {
  IQA_KPI_TEMPLATES,
  resolveApiUnitLabel,
  scoreToRag,
  unitSortOrder,
  worstRag,
  type RagOption,
} from "./constants.ts";

export interface SourceObservation {
  id: string;
  observedDate: string | null;
  campus: string | null;
  section: string | null;
  observerName: string | null;
  observerTitle: string | null;
  percentage: number | null;
  scoreEarned: number | null;
  scorePossible: number | null;
  generalRemarks: string | null;
}

export interface SourceObservationDetail {
  observationId: string;
  observedDate: string | null;
  campus: string | null;
  section: string | null;
  observerName: string | null;
  domain: string | null;
  indicator: string | null;
  score: number | null;
  status: string | null;
  remark: string | null;
}

export interface SourceDailyReport {
  id: string;
  visitDate: string | null;
  officerName: string | null;
  officerEmail: string | null;
  campus: string | null;
  sectionVisited: string | null;
  schoolActivity: string | null;
  generalNotes: string | null;
  followUpNotes: string | null;
  redFlags: string | null;
  greenFlags: string | null;
  lessonPlansRating: string | null;
  schemesOfWorkRating: string | null;
  syllabusCoverage: string | null;
  isNonObservation: boolean;
}

export interface SourceActionItem {
  id: string;
  createdAt: string | null;
  weekStart: string | null;
  officerName: string | null;
  ownerName: string | null;
  campus: string | null;
  category: string | null;
  issueTitle: string | null;
  issue: string | null;
  actionTitle: string | null;
  actionPlan: string | null;
  priority: string | null;
  dueDate: string | null;
  status: string | null;
  closedOn: string | null;
  closureNote: string | null;
  safeguarding: string | null;
}

export interface SourceMonthlyReport {
  officerName: string | null;
  month: string | null;
  overview: string | null;
  keyIssues: string | null;
  commendations: string | null;
  prioritiesNextMonth: string | null;
}

export interface SourceCompiledReport {
  reportType: string | null;
  period: string | null;
  execSummary: string | null;
  strategicReco: string | null;
  status: string | null;
}

export interface SourceWorkplanRow {
  officerName: string | null;
  workDate: string | null;
  location: string | null;
  campus: string | null;
  sectionVisited: string | null;
  focusNotes: string | null;
}

export interface SourceWorkplanActivity {
  month: string;
  activityType: string;
  label: string;
  startDate: string;
  endDate: string;
  campus: string | null;
  notes: string | null;
}

export interface PlanRow {
  activity: string;
  where: string;
  date: string;
  owner: string;
}

export interface ChallengeRow {
  issue: string;
  where: string;
  impact: "High" | "Medium" | "Low";
  action: string;
  from: string;
}

export interface DepartmentObserverDirectory {
  /** Lowercased names / canonical names belonging to HOD & QUASO (non-school-leader) staff. */
  allowedNames: string[];
  /** Lowercased emails belonging to HOD & QUASO staff. */
  allowedEmails: string[];
  /** Lowercased names / aliases of Principals & Headteachers explicitly excluded. */
  excludedLeaderNames: string[];
  /** Raw observer alias -> canonical name mapping. */
  aliasMap: Record<string, string>;
}

export interface IqaReportPeriodData {
  month: string;
  observations: SourceObservation[];
  observationDetails: SourceObservationDetail[];
  dailyReports: SourceDailyReport[];
  workplans: SourceWorkplanRow[];
  monthlyReports: SourceMonthlyReport[];
  compiledReports: SourceCompiledReport[];
}

export interface IqaSourceBundle {
  month: string;
  prevMonth: string;
  generatedAt: string;
  preparedBy: string;
  thresholds: {
    greenScoreMin: number;
    redScoreMax: number;
    actionOverdueDays: number;
  };
  departmentObservers: DepartmentObserverDirectory;
  current: IqaReportPeriodData;
  previous: IqaReportPeriodData;
  actionItems: SourceActionItem[];
  nextMonthWorkplans: SourceWorkplanRow[];
  nextMonthActivities: SourceWorkplanActivity[];
  savedPlan: PlanRow[];
}

export interface ElmAttachment {
  id: string;
  name: string;
  size: number;
}

export interface IqaReportApiData {
  preparedBy: string;
  date?: string;
  overall: RagOption | "";
  rag0: RagOption | "";
  rag1: RagOption | "";
  rag2: RagOption | "";
  achievements: string;
  concerns: string;
  support: string;
  bulletin: string;
  kpis: Array<{
    kpi: string;
    target: string;
    actual: string;
    last: string;
    rag: RagOption | "";
    comment: string;
  }>;
  visits: Array<{
    date: string;
    unit: string;
    officers: string;
    focus: string;
    findings: string;
    followup: string;
  }>;
  observations: Array<{
    unit: string;
    observed: string;
    good: string;
    strengths: string;
    improve: string;
  }>;
  curriculum: Array<{
    unit: string;
    coverage: string;
    sow: string;
    prep: string;
  }>;
  actionPlan: Array<{
    unit: string;
    action: string;
    priority: "P1" | "P2" | "P3" | "P4";
    due: string;
    status: "Done" | "In progress" | "Not started" | "Overdue";
    comment: string;
  }>;
  challenges: ChallengeRow[];
  prevActions: Array<{
    action: string;
    owner: string;
    due: string;
    status: "Done" | "In progress" | "Not started";
    comment: string;
  }>;
  plan: PlanRow[];
  evidence: string;
  attachments?: ElmAttachment[];
}

export interface BuildIqaReportOptions {
  todayIso?: string;
  submissionDate?: string;
  preparedBy?: string;
  kpiTargets?: Partial<Record<string, string>>;
  followUpFromLastMonth?: Array<{
    activity?: string;
    where?: string;
    date?: string;
    owner?: string;
  }>;
  attachments?: ElmAttachment[];
}

export interface BuildIqaReportResult {
  month: string;
  prevMonth: string;
  data: IqaReportApiData;
  warnings: string[];
  meta: {
    departmentObservationsCount: number;
    excludedNonDepartmentObservationsCount: number;
    departmentDailyVisitsCount: number;
    plannedVisitsCount: number;
  };
}

const LEADER_TITLE_RX = /head\s*teacher|principal|\bht\b/i;

function norm(v: string | null | undefined): string {
  return String(v || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function cleanLine(v: string | null | undefined, maxLen = 280): string {
  const s = String(v || "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  return s.length > maxLen ? `${s.slice(0, maxLen - 1).trimEnd()}…` : s;
}

function validIsoDate(v: string | null | undefined): string {
  const s = String(v || "").trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}

function monthEndIso(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return `${ym}-30`;
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export function isDepartmentObserver(
  observerName: string | null | undefined,
  observerTitle: string | null | undefined,
  observerEmail: string | null | undefined,
  directory: DepartmentObserverDirectory
): boolean {
  const rawName = String(observerName || "").trim();
  const canon = directory.aliasMap[norm(rawName)] || rawName;
  const nameKey = norm(canon);
  const emailKey = norm(observerEmail);
  const excludedSet = new Set(directory.excludedLeaderNames.map(norm));
  if (nameKey && excludedSet.has(nameKey)) return false;

  const allowedNameSet = new Set([
    ...directory.allowedNames.map(norm),
    ...Object.keys(HISTORICAL_OBSERVER_SECTIONS).map(norm),
  ]);
  const allowedEmailSet = new Set(directory.allowedEmails.map(norm));

  if (emailKey && allowedEmailSet.has(emailKey)) return true;
  if (nameKey && allowedNameSet.has(nameKey)) return true;

  // Fallback for historical rows where title says QUASO / Quality Assurance (never Headteacher/Principal)
  const title = String(observerTitle || "").trim();
  if (LEADER_TITLE_RX.test(title)) return false;
  return /quaso|quality\s*assurance|head of (?:qa|iqa|department)/i.test(title);
}

function computeObsPct(obs: SourceObservation): number | null {
  if (typeof obs.percentage === "number" && Number.isFinite(obs.percentage)) {
    return obs.percentage;
  }
  if (
    typeof obs.scoreEarned === "number" &&
    typeof obs.scorePossible === "number" &&
    obs.scorePossible > 0
  ) {
    return (obs.scoreEarned / obs.scorePossible) * 100;
  }
  return null;
}

function normalizePriorityCode(raw: string | null | undefined): "P1" | "P2" | "P3" | "P4" {
  const p = norm(raw).toUpperCase();
  if (p === "HIGH" || p === "P1") return "P1";
  if (p === "LOW" || p === "P3") return "P3";
  if (p === "P4") return "P4";
  return "P2";
}

function normalizeImpact(raw: string | null | undefined): "High" | "Medium" | "Low" {
  const p = norm(raw);
  if (p === "high" || p === "p1") return "High";
  if (p === "low" || p === "p3" || p === "p4") return "Low";
  return "Medium";
}

function normalizeActionPlanStatus(
  rawStatus: string | null | undefined,
  due: string,
  refIso: string
): "Done" | "In progress" | "Not started" | "Overdue" {
  const s = norm(rawStatus);
  if (s === "closed" || s === "done" || s === "completed") return "Done";
  if (due && due < refIso) return "Overdue";
  if (s === "open" || s === "in progress") return "In progress";
  return "Not started";
}

function normalizePrevActionStatus(
  rawStatus: string | null | undefined
): "Done" | "In progress" | "Not started" {
  const s = norm(rawStatus);
  if (s === "closed" || s === "done" || s === "completed") return "Done";
  if (s === "open" || s === "in progress" || s === "overdue") return "In progress";
  return "Not started";
}

interface PeriodMetrics {
  plannedVisits: number;
  actualVisits: number;
  visitCompletionPct: number | null;
  lessonsObserved: number;
  goodLessons: number;
  goodLessonsPct: number | null;
  schemesPct: number | null;
  schemesGood: number;
  schemesTotal: number;
  prepPct: number | null;
  prepGood: number;
  prepTotal: number;
  syllabusPct: number | null;
  syllabusGood: number;
  syllabusTotal: number;
  actionsDue: number;
  actionsClosed: number;
  actionsOnTimePct: number | null;
  overdueP1Units: string[];
}

function computePeriodRollup(
  period: IqaReportPeriodData,
  actionItems: SourceActionItem[],
  directory: DepartmentObserverDirectory,
  greenScoreMin: number,
  refIso: string
): {
  metrics: PeriodMetrics;
  deptObs: Array<SourceObservation & { pct: number; unit: string | null }>;
  excludedObsCount: number;
  deptDaily: SourceDailyReport[];
} {
  let excludedObsCount = 0;
  const deptObs: Array<SourceObservation & { pct: number; unit: string | null }> = [];
  for (const o of period.observations) {
    if (!isDepartmentObserver(o.observerName, o.observerTitle, null, directory)) {
      excludedObsCount++;
      continue;
    }
    const pct = computeObsPct(o);
    if (pct === null) continue;
    deptObs.push({
      ...o,
      pct,
      unit: resolveApiUnitLabel(o.campus, o.section),
    });
  }

  const deptDaily = period.dailyReports.filter(
    (d) =>
      norm(d.campus) !== "main office" &&
      isDepartmentObserver(d.officerName, null, d.officerEmail, directory)
  );

  const plannedVisits = period.workplans.filter(
    (w) =>
      norm(w.location) !== "main office" &&
      norm(w.campus) !== "main office" &&
      isDepartmentObserver(w.officerName, null, null, directory)
  ).length;

  const actualVisits = deptDaily.length;
  const visitCompletionPct =
    plannedVisits > 0 ? Math.min(100, Math.round((actualVisits / plannedVisits) * 100)) : null;

  const goodLessons = deptObs.filter((o) => o.pct >= greenScoreMin).length;
  const goodLessonsPct =
    deptObs.length > 0 ? Math.round((goodLessons / deptObs.length) * 100) : null;

  // Domain 1 indicator compliance from observation_details (score >= 3), falling back to Daily checks
  let schGood = 0;
  let schTotal = 0;
  let lpGood = 0;
  let lpTotal = 0;
  for (const det of period.observationDetails) {
    if (!isDepartmentObserver(det.observerName, null, null, directory)) continue;
    if (norm(det.status) === "excluded") continue;
    const score =
      typeof det.score === "number" && Number.isFinite(det.score)
        ? det.score
        : norm(det.status) === "not rated"
          ? 0
          : null;
    if (score === null) continue;
    const dom = norm(det.domain);
    const ind = norm(det.indicator);
    const isDom1 = dom.includes("domain 1") || dom.includes("professional documents");
    if (!isDom1) continue;
    if (ind === "schemes of work" || ind.includes("scheme")) {
      schTotal++;
      if (score >= 3) schGood++;
    }
    if (ind === "lesson plan" || ind === "lesson plans" || ind.includes("lesson prep")) {
      lpTotal++;
      if (score >= 3) lpGood++;
    }
  }

  let dailyPrepGood = 0;
  let dailyPrepTotal = 0;
  let sylGood = 0;
  let sylTotal = 0;
  for (const d of deptDaily) {
    const prep = norm(d.schemesOfWorkRating || d.lessonPlansRating);
    if (prep && prep !== "not checked") {
      dailyPrepTotal++;
      if (prep === "good") dailyPrepGood++;
    }
    const syl = norm(d.syllabusCoverage);
    if (syl && syl !== "not checked") {
      sylTotal++;
      if (syl === "good") sylGood++;
    }
  }

  const finalSchGood = schTotal > 0 ? schGood : dailyPrepGood;
  const finalSchTotal = schTotal > 0 ? schTotal : dailyPrepTotal;
  const finalLpGood = lpTotal > 0 ? lpGood : dailyPrepGood;
  const finalLpTotal = lpTotal > 0 ? lpTotal : dailyPrepTotal;

  const schemesPct =
    finalSchTotal > 0 ? Math.round((finalSchGood / finalSchTotal) * 100) : null;
  const prepPct = finalLpTotal > 0 ? Math.round((finalLpGood / finalLpTotal) * 100) : null;
  const syllabusPct = sylTotal > 0 ? Math.round((sylGood / sylTotal) * 100) : null;

  // Action plan timeliness for this month
  const start = `${period.month}-01`;
  const end = monthEndIso(period.month);
  let actionsDue = 0;
  let actionsClosed = 0;
  const overdueP1Set = new Set<string>();

  for (const a of actionItems) {
    if (norm(a.safeguarding) === "yes") continue;
    const due = validIsoDate(a.dueDate);
    const closed = norm(a.status) === "closed" || norm(a.status) === "done";
    if (due >= start && due <= end) {
      actionsDue++;
      if (closed) actionsClosed++;
    }
    if (!closed && normalizePriorityCode(a.priority) === "P1" && due && due < refIso) {
      const unit = resolveApiUnitLabel(a.campus, a.issueTitle || a.actionPlan);
      overdueP1Set.add(unit || cleanLine(a.campus, 80) || "Cross-campus");
    }
  }

  const actionsOnTimePct =
    actionsDue > 0 ? Math.round((actionsClosed / actionsDue) * 100) : null;

  return {
    metrics: {
      plannedVisits,
      actualVisits,
      visitCompletionPct,
      lessonsObserved: deptObs.length,
      goodLessons,
      goodLessonsPct,
      schemesPct,
      schemesGood: finalSchGood,
      schemesTotal: finalSchTotal,
      prepPct,
      prepGood: finalLpGood,
      prepTotal: finalLpTotal,
      syllabusPct,
      syllabusGood: sylGood,
      syllabusTotal: sylTotal,
      actionsDue,
      actionsClosed,
      actionsOnTimePct,
      overdueP1Units: Array.from(overdueP1Set).sort(),
    },
    deptObs,
    excludedObsCount,
    deptDaily,
  };
}

/** Pulls open non-safeguarding High/Medium action items as Section 8 challenges. */
export function buildChallengesFromActions(actions: SourceActionItem[]): ChallengeRow[] {
  const openItems = actions
    .filter((a) => {
      if (norm(a.safeguarding) === "yes") return false;
      const st = norm(a.status);
      if (st === "closed" || st === "done" || st === "completed") return false;
      const pr = normalizePriorityCode(a.priority);
      return pr === "P1" || pr === "P2";
    })
    .sort((a, b) => {
      const pa = normalizePriorityCode(a.priority);
      const pb = normalizePriorityCode(b.priority);
      return pa.localeCompare(pb) || String(a.dueDate || "9999").localeCompare(String(b.dueDate || "9999"));
    });

  const seen = new Set<string>();
  const out: ChallengeRow[] = [];
  for (const a of openItems) {
    const issue = cleanLine(a.issueTitle || a.issue, 220);
    const action = cleanLine(a.actionTitle || a.actionPlan, 220);
    if (!issue) continue;
    const mappedUnit = resolveApiUnitLabel(a.campus, `${a.issue || ""} ${a.actionPlan || ""}`);
    const where = mappedUnit || cleanLine(a.campus, 80) || "Cross-campus";
    const dedupeKey = `${norm(where)}|${norm(issue)}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push({
      issue,
      where,
      impact: normalizeImpact(a.priority),
      action,
      from: "",
    });
    if (out.length >= 10) break;
  }
  return out;
}

/** Builds a Section-6-compliant `data` payload for the ELM Dashboard v1 IQA Report API. */
export function buildIqaMonthlyReport(
  source: IqaSourceBundle,
  options: BuildIqaReportOptions = {}
): BuildIqaReportResult {
  const warnings: string[] = [];
  const todayIso = options.todayIso || source.generatedAt.slice(0, 10);
  const submissionDate = validIsoDate(options.submissionDate) || todayIso;
  const preparedBy = cleanLine(options.preparedBy || source.preparedBy, 120);

  const cur = computePeriodRollup(
    source.current,
    source.actionItems,
    source.departmentObservers,
    source.thresholds.greenScoreMin,
    todayIso
  );
  const prevEnd = monthEndIso(source.prevMonth);
  const prev = computePeriodRollup(
    source.previous,
    source.actionItems,
    source.departmentObservers,
    source.thresholds.greenScoreMin,
    prevEnd
  );

  // Build workplan lookup by officer|date for matching visit focus
  const wpLookup = new Map<string, SourceWorkplanRow[]>();
  for (const w of source.current.workplans) {
    const d = validIsoDate(w.workDate);
    if (!d) continue;
    const k = `${norm(w.officerName)}|${d}`;
    const list = wpLookup.get(k) || [];
    list.push(w);
    wpLookup.set(k, list);
  }

  // Section 4: visits (one row per Daily Report visit)
  const visits: IqaReportApiData["visits"] = [];
  let unmappedVisits = 0;
  for (const d of cur.deptDaily) {
    const date = validIsoDate(d.visitDate);
    const unit = resolveApiUnitLabel(d.campus, d.sectionVisited);
    if (!date || !unit) {
      unmappedVisits++;
      continue;
    }
    const wpCandidates = wpLookup.get(`${norm(d.officerName)}|${date}`) || [];
    const matchedWp =
      wpCandidates.find((w) => resolveApiUnitLabel(w.campus, w.sectionVisited) === unit) ||
      wpCandidates[0];
    const focus =
      cleanLine(matchedWp?.focusNotes, 160) ||
      cleanLine(d.sectionVisited ? `${d.sectionVisited} QA visit` : d.schoolActivity, 160);
    const findingsParts = [
      cleanLine(d.generalNotes, 220),
      d.redFlags ? `Red flags: ${cleanLine(d.redFlags, 140)}` : "",
      d.greenFlags ? `Commendations: ${cleanLine(d.greenFlags, 140)}` : "",
    ].filter(Boolean);
    visits.push({
      date,
      unit,
      officers: cleanLine(d.officerName, 120) || "QUASO Officer",
      focus,
      findings: findingsParts.join(" | "),
      followup: cleanLine(d.followUpNotes, 200),
    });
  }
  visits.sort((a, b) => a.date.localeCompare(b.date) || unitSortOrder(a.unit) - unitSortOrder(b.unit));
  if (unmappedVisits > 0) {
    warnings.push(
      `Skipped ${unmappedVisits} daily visit row(s) missing a valid date or section-specific campus label (e.g. Main Office or unspecified 200 Street section).`
    );
  }

  // Aggregate indicator strengths & areas to improve per unit from department observation_details
  const detByUnit = new Map<string, Map<string, { name: string; sum: number; count: number }>>();
  for (const det of source.current.observationDetails) {
    if (!isDepartmentObserver(det.observerName, null, null, source.departmentObservers)) continue;
    if (norm(det.status) === "excluded") continue;
    const score =
      typeof det.score === "number" && Number.isFinite(det.score)
        ? det.score
        : norm(det.status) === "not rated"
          ? 0
          : null;
    if (score === null) continue;
    const unit = resolveApiUnitLabel(det.campus, det.section);
    const ind = cleanLine(det.indicator, 120);
    if (!unit || !ind) continue;
    const map = detByUnit.get(unit) || new Map();
    const curInd = map.get(ind) || { name: ind, sum: 0, count: 0 };
    curInd.sum += score;
    curInd.count++;
    map.set(ind, curInd);
    detByUnit.set(unit, map);
  }

  // Section 5: observations by campus (no `pc` column!)
  const obsUnitMap = new Map<string, { observed: number; good: number }>();
  let unmappedObs = 0;
  for (const o of cur.deptObs) {
    if (!o.unit) {
      unmappedObs++;
      continue;
    }
    const row = obsUnitMap.get(o.unit) || { observed: 0, good: 0 };
    row.observed++;
    if (o.pct >= source.thresholds.greenScoreMin) row.good++;
    obsUnitMap.set(o.unit, row);
  }
  if (unmappedObs > 0) {
    warnings.push(
      `Skipped ${unmappedObs} observation(s) without a mapped 13-campus unit label.`
    );
  }

  const observations: IqaReportApiData["observations"] = Array.from(obsUnitMap.entries())
    .sort((a, b) => unitSortOrder(a[0]) - unitSortOrder(b[0]))
    .map(([unit, stats]) => {
      const inds = Array.from((detByUnit.get(unit) || new Map()).values()).map((it) => ({
        name: it.name,
        avg: it.sum / it.count,
        count: it.count,
      }));
      const strengths = inds
        .filter((it) => it.avg >= 2.8)
        .sort((a, b) => b.avg - a.avg || b.count - a.count)
        .slice(0, 3)
        .map((it) => it.name)
        .join("; ");
      const improve = inds
        .filter((it) => it.avg < 3)
        .sort((a, b) => a.avg - b.avg || b.count - a.count)
        .slice(0, 3)
        .map((it) => `${it.name} (${(Math.round(it.avg * 10) / 10).toFixed(1)}/3)`)
        .join("; ");
      return {
        unit,
        observed: String(stats.observed),
        good: String(stats.good),
        strengths,
        improve,
      };
    });

  // Section 6: curriculum metrics by campus (numbers without %)
  const curUnitMap = new Map<
    string,
    { schGood: number; schTotal: number; lpGood: number; lpTotal: number; dPrepGood: number; dPrepTotal: number; sylGood: number; sylTotal: number }
  >();
  const getCur = (unit: string) => {
    const existing = curUnitMap.get(unit);
    if (existing) return existing;
    const blank = {
      schGood: 0,
      schTotal: 0,
      lpGood: 0,
      lpTotal: 0,
      dPrepGood: 0,
      dPrepTotal: 0,
      sylGood: 0,
      sylTotal: 0,
    };
    curUnitMap.set(unit, blank);
    return blank;
  };
  for (const det of source.current.observationDetails) {
    if (!isDepartmentObserver(det.observerName, null, null, source.departmentObservers)) continue;
    if (norm(det.status) === "excluded") continue;
    const score = typeof det.score === "number" && Number.isFinite(det.score) ? det.score : null;
    if (score === null) continue;
    const unit = resolveApiUnitLabel(det.campus, det.section);
    const dom = norm(det.domain);
    const ind = norm(det.indicator);
    if (!unit || (!dom.includes("domain 1") && !dom.includes("professional documents"))) continue;
    const c = getCur(unit);
    if (ind === "schemes of work" || ind.includes("scheme")) {
      c.schTotal++;
      if (score >= 3) c.schGood++;
    }
    if (ind === "lesson plan" || ind === "lesson plans" || ind.includes("lesson prep")) {
      c.lpTotal++;
      if (score >= 3) c.lpGood++;
    }
  }
  for (const d of cur.deptDaily) {
    const unit = resolveApiUnitLabel(d.campus, d.sectionVisited);
    if (!unit) continue;
    const c = getCur(unit);
    const prep = norm(d.schemesOfWorkRating || d.lessonPlansRating);
    if (prep && prep !== "not checked") {
      c.dPrepTotal++;
      if (prep === "good") c.dPrepGood++;
    }
    const syl = norm(d.syllabusCoverage);
    if (syl && syl !== "not checked") {
      c.sylTotal++;
      if (syl === "good") c.sylGood++;
    }
  }
  const curriculum: IqaReportApiData["curriculum"] = Array.from(curUnitMap.entries())
    .sort((a, b) => unitSortOrder(a[0]) - unitSortOrder(b[0]))
    .map(([unit, c]) => {
      const coverage = c.sylTotal > 0 ? String(Math.round((c.sylGood / c.sylTotal) * 100)) : "";
      const sow =
        c.schTotal > 0
          ? String(Math.round((c.schGood / c.schTotal) * 100))
          : c.dPrepTotal > 0
            ? String(Math.round((c.dPrepGood / c.dPrepTotal) * 100))
            : "";
      const prep =
        c.lpTotal > 0
          ? String(Math.round((c.lpGood / c.lpTotal) * 100))
          : c.dPrepTotal > 0
            ? String(Math.round((c.dPrepGood / c.dPrepTotal) * 100))
            : "";
      return { unit, coverage, sow, prep };
    })
    .filter((r) => r.coverage || r.sow || r.prep);

  // Section 7: actionPlan (month-scoped or open non-safeguarding action_items with valid unit)
  const monthStart = `${source.month}-01`;
  const monthEnd = monthEndIso(source.month);
  const seenActionKeys = new Set<string>();
  const actionPlan: IqaReportApiData["actionPlan"] = [];
  let unmappedActions = 0;

  for (const a of source.actionItems) {
    if (norm(a.safeguarding) === "yes") continue;
    const due = validIsoDate(a.dueDate);
    const created = validIsoDate(a.createdAt);
    const closed = norm(a.status) === "closed" || norm(a.status) === "done";
    const inScope =
      (due >= monthStart && due <= monthEnd) ||
      (created >= monthStart && created <= monthEnd) ||
      (!closed && due && due <= monthEnd);
    if (!inScope) continue;

    const unit = resolveApiUnitLabel(a.campus, `${a.issue || ""} ${a.actionPlan || ""}`);
    if (!unit) {
      unmappedActions++;
      continue;
    }
    const actionText = cleanLine(a.actionTitle || a.actionPlan || a.issue, 220);
    if (!actionText) continue;
    const key = `${unit}|${norm(actionText)}`;
    if (seenActionKeys.has(key)) continue;
    seenActionKeys.add(key);

    const cmt = [
      a.ownerName ? `Owner: ${a.ownerName}` : "",
      cleanLine(a.closureNote, 120),
    ]
      .filter(Boolean)
      .join(" — ");

    actionPlan.push({
      unit,
      action: actionText,
      priority: normalizePriorityCode(a.priority),
      due,
      status: normalizeActionPlanStatus(a.status, due, todayIso),
      comment: cmt,
    });
  }
  if (unmappedActions > 0) {
    warnings.push(
      `Excluded ${unmappedActions} action item(s) without a campus-specific API unit label (for example cross-campus or blank campus).`
    );
  }

  // Section 3: 8 KPI rows
  const m = cur.metrics;
  const p = prev.metrics;
  const kpiActuals: string[] = [
    m.visitCompletionPct !== null ? String(m.visitCompletionPct) : m.actualVisits > 0 ? String(m.actualVisits) : "",
    String(m.lessonsObserved),
    m.goodLessonsPct !== null ? String(m.goodLessonsPct) : "",
    m.schemesPct !== null ? String(m.schemesPct) : "",
    m.prepPct !== null ? String(m.prepPct) : "",
    m.syllabusPct !== null ? String(m.syllabusPct) : "",
    m.actionsOnTimePct !== null ? String(m.actionsOnTimePct) : "",
    String(m.overdueP1Units.length),
  ];
  const kpiLast: string[] = [
    p.visitCompletionPct !== null ? String(p.visitCompletionPct) : "",
    String(p.lessonsObserved),
    p.goodLessonsPct !== null ? String(p.goodLessonsPct) : "",
    p.schemesPct !== null ? String(p.schemesPct) : "",
    p.prepPct !== null ? String(p.prepPct) : "",
    p.syllabusPct !== null ? String(p.syllabusPct) : "",
    p.actionsOnTimePct !== null ? String(p.actionsOnTimePct) : "",
    String(p.overdueP1Units.length),
  ];
  const kpiRags: Array<RagOption | ""> = [
    scoreToRag(m.visitCompletionPct, 90, 75),
    m.lessonsObserved > 0 ? "Green" : "Amber",
    scoreToRag(m.goodLessonsPct, 75, 60),
    scoreToRag(m.schemesPct, 85, 70),
    scoreToRag(m.prepPct, 85, 70),
    scoreToRag(m.syllabusPct, 85, 70),
    scoreToRag(m.actionsOnTimePct, 80, 60),
    m.overdueP1Units.length === 0 ? "Green" : m.overdueP1Units.length <= 2 ? "Amber" : "Red",
  ];
  const kpiComments: string[] = [
    m.plannedVisits > 0
      ? `${m.actualVisits} of ${m.plannedVisits} planned QUASO visits logged in Daily.`
      : `${m.actualVisits} QUASO visit(s) logged (no planned workplan entries).`,
    `${m.lessonsObserved} department lesson observation(s) across ${observations.length} campus unit(s).`,
    m.lessonsObserved > 0
      ? `${m.goodLessons} of ${m.lessonsObserved} rated Good or better (>=${source.thresholds.greenScoreMin}%).`
      : "No department observations recorded.",
    m.schemesTotal > 0 ? `${m.schemesGood}/${m.schemesTotal} checks compliant.` : "No schemes checks logged.",
    m.prepTotal > 0 ? `${m.prepGood}/${m.prepTotal} checks compliant.` : "No lesson prep checks logged.",
    m.syllabusTotal > 0 ? `${m.syllabusGood}/${m.syllabusTotal} checks Good.` : "No syllabus checks logged.",
    m.actionsDue > 0
      ? `${m.actionsClosed} of ${m.actionsDue} due action(s) closed.`
      : `No actions due in ${source.month}.`,
    m.overdueP1Units.length > 0
      ? `Campuses: ${m.overdueP1Units.join(", ")}.`
      : "No campuses with overdue P1 actions.",
  ];

  const kpis = IQA_KPI_TEMPLATES.map((tpl, idx) => ({
    kpi: tpl.kpi,
    target: options.kpiTargets?.[tpl.kpi] ?? tpl.target,
    actual: kpiActuals[idx] ?? "",
    last: kpiLast[idx] ?? "",
    rag: kpiRags[idx] ?? "",
    comment: kpiComments[idx] ?? "",
  }));

  // Section 2: RAGs & narratives
  const rag0 = kpiRags[2] || kpiRags[0] || "";
  const rag1 = worstRag([kpiRags[3], kpiRags[4], kpiRags[5]]) || "";
  const rag2 = worstRag([kpiRags[6], kpiRags[7]]) || "";
  const overall = worstRag([rag0, rag1, rag2]) || "";

  const monthlyCompiled = source.current.compiledReports.find(
    (c) => norm(c.reportType) === "monthly" && c.period === source.month
  );
  const commendations = source.current.monthlyReports
    .map((r) => cleanLine(r.commendations, 260))
    .filter(Boolean);
  const overviews = source.current.monthlyReports
    .map((r) => cleanLine(r.overview, 260))
    .filter(Boolean);
  const achievements =
    cleanLine(monthlyCompiled?.execSummary, 1400) ||
    (commendations.length > 0 ? commendations.join("\n") : overviews.join("\n"));

  const keyIssues = Array.from(
    new Set(
      source.current.monthlyReports
        .flatMap((r) => String(r.keyIssues || "").split(/\r?\n/))
        .map((l) => cleanLine(l, 220))
        .filter(Boolean)
    )
  ).slice(0, 8);
  const concerns = keyIssues.join("\n");
  const support = cleanLine(monthlyCompiled?.strategicReco, 1200);

  // Section 8: challenges, prevActions, plan, evidence
  const challenges = buildChallengesFromActions(source.actionItems);

  const prevStart = `${source.prevMonth}-01`;
  const prevActionsPool = source.actionItems.filter((a) => {
    if (norm(a.safeguarding) === "yes") return false;
    const c = validIsoDate(a.createdAt);
    const w = validIsoDate(a.weekStart);
    return (c >= prevStart && c <= prevEnd) || (w >= prevStart && w <= prevEnd);
  });

  const prevActions: IqaReportApiData["prevActions"] = [];
  if (options.followUpFromLastMonth && options.followUpFromLastMonth.length > 0) {
    for (const f of options.followUpFromLastMonth) {
      const activity = cleanLine(f.activity, 220);
      if (!activity) continue;
      const matched = prevActionsPool.find((a) => {
        const hay = norm(`${a.campus} ${a.actionTitle} ${a.actionPlan}`);
        const needle = norm(activity).slice(0, 24);
        return needle && hay.includes(needle);
      });
      prevActions.push({
        action: activity,
        owner: cleanLine(f.owner || matched?.ownerName || matched?.officerName, 80),
        due: validIsoDate(f.date || matched?.dueDate),
        status: normalizePrevActionStatus(matched?.status),
        comment: cleanLine(matched?.closureNote, 180),
      });
    }
  } else {
    for (const a of prevActionsPool.slice(0, 8)) {
      const action = cleanLine(a.actionTitle || a.actionPlan || a.issue, 180);
      if (!action) continue;
      prevActions.push({
        action: a.campus ? `${a.campus}: ${action}` : action,
        owner: cleanLine(a.ownerName || a.officerName, 80),
        due: validIsoDate(a.dueDate),
        status: normalizePrevActionStatus(a.status),
        comment: cleanLine(a.closureNote, 180),
      });
    }
  }

  // Next month plan: saved AI/edited plan takes precedence, else scheduled next-month workplans
  const plan: PlanRow[] =
    source.savedPlan.length > 0
      ? source.savedPlan.map((pRow) => ({
          activity: cleanLine(pRow.activity, 220),
          where: cleanLine(pRow.where, 100),
          date: validIsoDate(pRow.date),
          owner: cleanLine(pRow.owner, 80),
        }))
      : [
          ...source.nextMonthActivities.map((act) => ({
            activity: cleanLine(act.label, 220),
            where:
              resolveApiUnitLabel(act.campus, "") ||
              cleanLine(act.campus, 100) ||
              "All campuses",
            date: validIsoDate(act.startDate),
            owner: "Head of IQA",
          })),
          ...source.nextMonthWorkplans
            .filter(
              (w) =>
                norm(w.location) !== "main office" &&
                isDepartmentObserver(w.officerName, null, null, source.departmentObservers)
            )
            .slice(0, 12)
            .map((w) => ({
              activity: cleanLine(w.focusNotes, 220) || "Planned campus QA visit",
              where:
                resolveApiUnitLabel(w.campus, w.sectionVisited) ||
                cleanLine(w.campus, 100),
              date: validIsoDate(w.workDate),
              owner: cleanLine(w.officerName, 80),
            })),
        ].filter((row) => row.activity);

  const evidence = `Department records in ELM QA Dashboard for ${source.month}: ${cur.deptObs.length} department lesson observation(s), ${cur.deptDaily.length} daily campus visit log(s), ${source.current.monthlyReports.length} monthly officer report(s), ${actionPlan.length} campus action plan record(s).`;

  const data: IqaReportApiData = {
    preparedBy,
    date: submissionDate,
    overall,
    rag0,
    rag1,
    rag2,
    achievements,
    concerns,
    support,
    bulletin: "",
    kpis,
    visits,
    observations,
    curriculum,
    actionPlan,
    challenges,
    prevActions,
    plan,
    evidence,
    ...(options.attachments && options.attachments.length > 0
      ? { attachments: options.attachments }
      : {}),
  };

  return {
    month: source.month,
    prevMonth: source.prevMonth,
    data,
    warnings,
    meta: {
      departmentObservationsCount: cur.deptObs.length,
      excludedNonDepartmentObservationsCount: cur.excludedObsCount,
      departmentDailyVisitsCount: cur.deptDaily.length,
      plannedVisitsCount: m.plannedVisits,
    },
  };
}
