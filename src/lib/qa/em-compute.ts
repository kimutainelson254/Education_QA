import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import {
  actionItems,
  dailyReports,
  emAutofillPayloads,
  monthlyReports,
  observations,
  teachers,
} from "@/db/schema";
import { getAllSettings } from "@/lib/settings/store";
import { computeActionOverdue, reportingUnit, todayNairobiIso } from "./rules";

export interface EmComputedSummary {
  month: string;
  generatedAt: string;
  kpi: {
    lessonsObserved: number;
    avgScorePct: number | null;
    greenPct: number;
    redFlags: number;
    dailyVisitsCount: number;
    nonObsVisitsCount: number;
    lateBusesTotal: number;
    openActionsCount: number;
    overdueActionsCount: number;
    activeTeachersCount: number;
    teachersObservedCount: number;
  };
  campusObs: Array<{
    campus: string;
    lessons: number;
    avgScorePct: number;
    green: number;
    red: number;
    visits: number;
  }>;
  highlights: string[];
  concerns: string[];
}

export async function computeEducationManagerSummary(
  d1: D1Database,
  requestedMonth?: string
): Promise<EmComputedSummary> {
  const today = todayNairobiIso();
  const month =
    requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth)
      ? requestedMonth
      : today.slice(0, 7);

  const db = getDb(d1);
  const [{ values: settings }, allObs, allDaily, allActions, allTeachers, allMonthly] =
    await Promise.all([
      getAllSettings(d1),
      db.select().from(observations).orderBy(desc(observations.observedDate)),
      db.select().from(dailyReports),
      db.select().from(actionItems),
      db.select().from(teachers),
      db.select().from(monthlyReports),
    ]);

  const monthObs = allObs.filter((o) => o.observedDate?.startsWith(month));
  const monthDaily = allDaily.filter((d) => d.visitDate?.startsWith(month));
  const obsDaily = monthDaily.filter((d) => !d.isNonObservation);
  const nonObsDaily = monthDaily.filter((d) => d.isNonObservation);

  const greenMin = settings.thresholds.greenScoreMin;
  const redMax = settings.thresholds.redScoreMax;
  let greenCount = 0;
  let redCount = 0;
  let pctSum = 0;
  const teacherSet = new Set<string>();
  const campusMap = new Map<
    string,
    { campus: string; lessons: number; sum: number; green: number; red: number; visits: number }
  >();

  for (const o of monthObs) {
    const pct = Number(o.percentage ?? 0);
    pctSum += pct;
    if (pct >= greenMin) greenCount++;
    else if (pct > 0 && pct < redMax) redCount++;
    if (o.teacherName) teacherSet.add(o.teacherName.trim().toLowerCase());

    const unit = reportingUnit(o.campus, o.section, settings.campuses, settings.new_hargeisa_units);
    const c = campusMap.get(unit) || { campus: unit, lessons: 0, sum: 0, green: 0, red: 0, visits: 0 };
    c.lessons++;
    c.sum += pct;
    if (pct >= greenMin) c.green++;
    else if (pct > 0 && pct < redMax) c.red++;
    campusMap.set(unit, c);
  }

  for (const d of monthDaily) {
    const unit = reportingUnit(d.campus, d.sectionVisited, settings.campuses, settings.new_hargeisa_units);
    const c = campusMap.get(unit) || { campus: unit, lessons: 0, sum: 0, green: 0, red: 0, visits: 0 };
    c.visits++;
    campusMap.set(unit, c);
  }

  const openActions = allActions.filter((a) => (a.status || "Open") !== "Closed");
  const overdueActions = openActions.filter(
    (a) =>
      computeActionOverdue(
        { status: a.status, createdAt: a.createdAt, closedOn: a.closedOn, dueDate: a.dueDate },
        today,
        settings.thresholds.actionOverdueDays
      ).overdue
  );

  const monthReports = allMonthly.filter((m) => m.month === month);
  const highlights = monthReports
    .map((m) => m.commendations || "")
    .flatMap((t) => t.split(/\r?\n/))
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 6);
  const concerns = monthReports
    .map((m) => m.keyIssues || "")
    .flatMap((t) => t.split(/\r?\n/))
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 6);

  return {
    month,
    generatedAt: new Date().toISOString(),
    kpi: {
      lessonsObserved: monthObs.length,
      avgScorePct: monthObs.length ? Math.round((pctSum / monthObs.length) * 10) / 10 : null,
      greenPct: monthObs.length ? Math.round((greenCount / monthObs.length) * 100) : 0,
      redFlags: redCount,
      dailyVisitsCount: obsDaily.length,
      nonObsVisitsCount: nonObsDaily.length,
      lateBusesTotal: obsDaily.reduce((s, d) => s + Number(d.lateBusesCount ?? 0), 0),
      openActionsCount: openActions.length,
      overdueActionsCount: overdueActions.length,
      activeTeachersCount: allTeachers.filter((t) => t.status === "Active").length,
      teachersObservedCount: teacherSet.size,
    },
    campusObs: Array.from(campusMap.values())
      .map((c) => ({
        campus: c.campus,
        lessons: c.lessons,
        avgScorePct: c.lessons ? Math.round((c.sum / c.lessons) * 10) / 10 : 0,
        green: c.green,
        red: c.red,
        visits: c.visits,
      }))
      .sort((a, b) => b.lessons - a.lessons),
    highlights,
    concerns,
  };
}

export async function getStoredEmPayload(d1: D1Database, requestedMonth?: string) {
  const db = getDb(d1);
  const rows = await db
    .select()
    .from(emAutofillPayloads)
    .orderBy(desc(emAutofillPayloads.updatedAt));

  if (requestedMonth) {
    const match = rows.find((r) => r.month === requestedMonth);
    if (match) {
      try {
        return { source: "synced" as const, row: match, data: JSON.parse(match.payloadJson) };
      } catch {
        // fallback below
      }
    }
  } else if (rows[0]) {
    try {
      return { source: "synced" as const, row: rows[0], data: JSON.parse(rows[0].payloadJson) };
    } catch {
      // fallback below
    }
  }

  const computed = await computeEducationManagerSummary(d1, requestedMonth);
  return { source: "live" as const, row: null, data: computed };
}
