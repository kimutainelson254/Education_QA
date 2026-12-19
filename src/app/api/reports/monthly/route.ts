import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { actionItems, dailyReports, monthlyReports, observations, weeklyReports } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { getAllSettings } from "@/lib/settings/store";
import {
  clusterIssues,
  computeActionOverdue,
  countActiveSchoolDaysInMonth,
  evaluateSchoolClosureStatus,
  monthlyDeadlineIso,
  todayNairobiIso,
  weekStartFor,
} from "@/lib/qa/rules";

const MonthlySubmitSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, "Choose a valid month (YYYY-MM)."),
  overview: z.string().trim().min(10, "Enter a monthly overview (at least 10 characters)."),
  keyIssues: z.string().trim().optional().default(""),
  actionsStatus: z.string().trim().optional().default(""),
  training: z.string().trim().optional().default(""),
  pacingCurriculum: z.string().trim().optional().default(""),
  commendations: z.string().trim().optional().default(""),
  prioritiesNextMonth: z.string().trim().min(10, "Enter priorities for next month."),
});

function prevMonthKey(ym: string): string {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  const canReports =
    auth.perms.has("reports") || auth.perms.has("tracker") || auth.user.role === "HOD";
  if (!canReports) {
    return NextResponse.json({ error: "Your account cannot access Monthly Reports." }, { status: 403 });
  }

  const today = todayNairobiIso();
  const reqMonth = request.nextUrl.searchParams.get("month");
  const month = reqMonth && /^\d{4}-\d{2}$/.test(reqMonth) ? reqMonth : today.slice(0, 7);
  const prevMonth = prevMonthKey(month);

  const db = getDb(env.DB);
  const [{ values: settings }, allObs, allDaily, allWeekly, allActions, allMonthly] = await Promise.all([
    getAllSettings(env.DB),
    db.select().from(observations),
    db.select().from(dailyReports),
    db.select().from(weeklyReports),
    db.select().from(actionItems),
    db.select().from(monthlyReports).orderBy(desc(monthlyReports.month), desc(monthlyReports.submittedAt)),
  ]);

  const scopeList = settings.report_scope[auth.user.name] || [auth.user.name];
  const scopeSet = new Set(scopeList.map((n) => n.trim().toLowerCase()));
  const myEmailLower = auth.user.email.trim().toLowerCase();
  const myNameLower = auth.user.name.trim().toLowerCase();

  const filterObs = (m: string) =>
    allObs.filter(
      (o) =>
        o.observedDate?.startsWith(m) &&
        scopeSet.has((o.observerName || "").trim().toLowerCase())
    );

  const curObs = filterObs(month);
  const prevObs = filterObs(prevMonth);
  const calcAvg = (rows: typeof curObs) =>
    rows.length
      ? Math.round((rows.reduce((s, r) => s + Number(r.percentage ?? 0), 0) / rows.length) * 10) / 10
      : null;

  const curDaily = allDaily.filter(
    (d) =>
      d.visitDate?.startsWith(month) &&
      (scopeSet.has((d.officerName || "").trim().toLowerCase()) ||
        (d.officerEmail || "").trim().toLowerCase() === myEmailLower)
  );
  const lateBuses = curDaily
    .filter((d) => !d.isNonObservation)
    .reduce((s, d) => s + Number(d.lateBusesCount ?? 0), 0);

  const curWeeks = allWeekly
    .filter(
      (w) =>
        (w.weekStart?.startsWith(month) || w.weekEnd?.startsWith(month)) &&
        (scopeSet.has((w.officerName || "").trim().toLowerCase()) ||
          (w.officerEmail || "").trim().toLowerCase() === myEmailLower)
    )
    .sort((a, b) => String(a.weekStart || "").localeCompare(String(b.weekStart || "")));

  const issueInputs: Array<{ text: string; period: string }> = [];
  for (const w of curWeeks) {
    const p = w.weekEnd || w.weekStart || month;
    [w.safetyIssue, w.academicIssue, w.curriculumIssue, w.staffingIssue]
      .filter(Boolean)
      .forEach((raw) => {
        String(raw)
          .split(/\r?\n/)
          .forEach((line) => issueInputs.push({ text: line, period: p }));
      });
  }
  const recurringIssues = clusterIssues(issueInputs).slice(0, 8);
  const weeksIncluded = Array.from(
    new Set(curObs.map((o) => (o.observedDate ? weekStartFor(o.observedDate) : "")).filter(Boolean))
  ).sort();

  const canAll = auth.user.role === "HOD" || auth.user.role === "Education Manager";
  const visibleMonthly = canAll
    ? allMonthly
    : allMonthly.filter(
        (m) =>
          (m.officerEmail || "").trim().toLowerCase() === myEmailLower ||
          (m.officerName || "").trim().toLowerCase() === myNameLower
      );

  const scopedActions = allActions.filter(
    (a) =>
      (a.officerEmail || "").trim().toLowerCase() === myEmailLower ||
      scopeSet.has((a.officerName || "").trim().toLowerCase())
  );
  let openActionsCount = 0;
  let overdueActionsCount = 0;
  let closedThisMonthCount = 0;
  for (const a of scopedActions) {
    if ((a.status || "Open") === "Closed") {
      if (a.closedOn?.startsWith(month)) closedThisMonthCount += 1;
    } else {
      openActionsCount += 1;
      if (computeActionOverdue(a, today, settings.thresholds?.actionOverdueDays ?? 14).overdue) {
        overdueActionsCount += 1;
      }
    }
  }
  const actionsSummary = {
    openCount: openActionsCount,
    overdueCount: overdueActionsCount,
    closedCount: closedThisMonthCount,
    summaryText: `${closedThisMonthCount} action item(s) closed during ${month}; ${openActionsCount} remain open (${overdueActionsCount} overdue).`,
  };

  const avgCur = calcAvg(curObs);
  const avgPrev = calcAvg(prevObs);
  const scoreDeltaText =
    avgCur !== null && avgPrev !== null
      ? ` (${avgCur >= avgPrev ? "+" : ""}${Math.round((avgCur - avgPrev) * 10) / 10} pp vs ${prevMonth})`
      : "";
  const autoOverview = `Across ${weeksIncluded.length} active week(s) (${curWeeks.length} weekly compilation(s) and ${new Set(curDaily.map((d) => d.visitDate)).size} reported day(s)), ${curObs.length} lesson(s) were observed compared with ${prevObs.length} in ${prevMonth}. Overall average score stood at ${avgCur !== null ? `${avgCur}%` : "N/A"}${scoreDeltaText}, with ${lateBuses} late bus incident(s) logged.`;

  const joinWeekly = (vals: Array<string | null | undefined>) =>
    Array.from(new Set(vals.map((v) => String(v || "").trim()).filter(Boolean)))
      .slice(0, 6)
      .join("\n");

  const weeklyBreakdown = curWeeks.map((w) => ({
    id: w.id,
    weekStart: w.weekStart || "",
    weekEnd: w.weekEnd || "",
    officerName: w.officerName || "",
    lessonsObserved: w.lessonsObserved ?? 0,
    avgScore: w.avgScore ?? null,
    lateBuses: w.lateBuses ?? 0,
    daysReported: w.daysReported ?? 0,
    overview: w.operationalOverview || "",
  }));

  const closureStatus = evaluateSchoolClosureStatus({
    dateIso: today,
    calendar: settings.academic_calendar,
  });
  const monthSchoolDays = countActiveSchoolDaysInMonth(
    month,
    settings.academic_calendar
  );

  return NextResponse.json({
    month,
    prevMonth,
    deadlineIso: closureStatus.isClosed || monthSchoolDays === 0 ? "" : monthlyDeadlineIso(month),
    closureStatus,
    monthSchoolDays,
    computed: {
      lessonsObserved: curObs.length,
      prevLessonsObserved: prevObs.length,
      avgScore: avgCur,
      prevAvgScore: avgPrev,
      daysReported: new Set(curDaily.map((d) => d.visitDate)).size,
      lateBuses,
      weeksIncluded,
      recurringIssues,
      weeklyCount: curWeeks.length,
      weeklyBreakdown,
      actionsSummary,
      autoOverview,
      autoTraining: joinWeekly(curWeeks.map((w) => w.trainingConducted)),
      autoPacing: joinWeekly(curWeeks.map((w) => w.pacingCurriculum)),
      autoCommendations: joinWeekly(curWeeks.map((w) => w.commendations)),
      autoRecommendations: joinWeekly(curWeeks.map((w) => w.recommendations)),
    },
    reports: visibleMonthly.slice(0, 40),
  });
}

export async function POST(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "reports");
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = MonthlySubmitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Check monthly report fields." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const db = getDb(env.DB);
  const nowIso = new Date().toISOString();
  const [{ values: settings }, allObs, allDaily] = await Promise.all([
    getAllSettings(env.DB),
    db.select().from(observations),
    db.select().from(dailyReports),
  ]);

  const scopeList = settings.report_scope[auth.user.name] || [auth.user.name];
  const scopeSet = new Set(scopeList.map((n) => n.trim().toLowerCase()));
  const myEmailLower = auth.user.email.trim().toLowerCase();

  const curObs = allObs.filter(
    (o) => o.observedDate?.startsWith(d.month) && scopeSet.has((o.observerName || "").trim().toLowerCase())
  );
  const curDaily = allDaily.filter(
    (dr) =>
      dr.visitDate?.startsWith(d.month) &&
      (scopeSet.has((dr.officerName || "").trim().toLowerCase()) ||
        (dr.officerEmail || "").trim().toLowerCase() === myEmailLower)
  );

  const avgScore = curObs.length
    ? Math.round((curObs.reduce((s, o) => s + Number(o.percentage ?? 0), 0) / curObs.length) * 10) / 10
    : null;
  const lateBuses = curDaily
    .filter((dr) => !dr.isNonObservation)
    .reduce((s, dr) => s + Number(dr.lateBusesCount ?? 0), 0);
  const weeksIncluded = Array.from(
    new Set(curObs.map((o) => (o.observedDate ? weekStartFor(o.observedDate) : "")).filter(Boolean))
  )
    .sort()
    .join(", ");

  const existing = await db
    .select({ id: monthlyReports.id })
    .from(monthlyReports)
    .where(and(eq(monthlyReports.officerEmail, auth.user.email), eq(monthlyReports.month, d.month)))
    .limit(1);

  const reportId = existing[0]?.id || crypto.randomUUID();
  const rowHash = `app:${reportId}:${nowIso}`;
  const payload = {
    submittedAt: nowIso,
    officerName: auth.user.name,
    section: auth.user.section || "Department",
    month: d.month,
    weeksIncluded: weeksIncluded || null,
    lessonsObserved: curObs.length,
    avgScore,
    lateBuses,
    overview: d.overview,
    keyIssues: d.keyIssues || null,
    actionsStatus: d.actionsStatus || null,
    training: d.training || null,
    pacingCurriculum: d.pacingCurriculum || null,
    commendations: d.commendations || null,
    prioritiesNextMonth: d.prioritiesNextMonth,
    officerEmail: auth.user.email,
    status: "Submitted",
    rowHash,
    sourceSheet: "App",
    sourceRow: null,
    importedAt: nowIso,
  };

  if (existing[0]) {
    await db.update(monthlyReports).set(payload).where(eq(monthlyReports.id, reportId));
  } else {
    await db.insert(monthlyReports).values({ id: reportId, ...payload });
  }

  await recordAudit(env.DB, {
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "monthly_report_saved",
    entityType: "monthly_report",
    entityId: reportId,
    newValue: { month: d.month, lessonsObserved: curObs.length, avgScore },
  });

  return NextResponse.json({
    ok: true,
    id: reportId,
    message: existing[0] ? "Monthly report updated." : "Monthly report saved to D1.",
  });
}
