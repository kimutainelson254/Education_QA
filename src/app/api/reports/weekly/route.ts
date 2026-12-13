import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { actionItems, dailyReports, observations, weeklyReports } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { getAllSettings } from "@/lib/settings/store";
import {
  addDaysIso,
  computeActionOverdue,
  eachDayIso,
  isSchoolDay,
  lastWednesday,
  normalizeCampus,
  todayNairobiIso,
  weekStartFor,
} from "@/lib/qa/rules";

const WeeklySubmitSchema = z.object({
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid week start date."),
  reportMode: z.enum(["standard", "non_obs"]).default("standard"),
  operationalOverview: z.string().trim().min(10, "Enter an operational overview (at least 10 characters)."),
  systemicWeaknesses: z.string().trim().optional().default(""),
  trainingConducted: z.string().trim().optional().default(""),
  pacingCurriculum: z.string().trim().optional().default(""),
  recommendations: z.string().trim().min(10, "Enter strategic recommendations (at least 10 characters)."),
  commendations: z.string().trim().optional().default(""),
  redFlags: z.string().trim().optional().default(""),
  greenFlags: z.string().trim().optional().default(""),
  newActions: z
    .array(
      z.object({
        category: z.string().trim().min(1),
        campus: z.string().trim().optional().default(""),
        issueTitle: z.string().trim().optional().default(""),
        issue: z.string().trim().min(5),
        actionPlan: z.string().trim().min(5),
        priority: z.enum(["Low", "Medium", "High"]).default("Medium"),
        safeguarding: z.boolean().default(false),
      })
    )
    .optional()
    .default([]),
});

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  const canReports =
    auth.perms.has("reports") || auth.perms.has("tracker") || auth.user.role === "HOD";
  if (!canReports) {
    return NextResponse.json(
      { error: "Your account cannot access Weekly Reports." },
      { status: 403 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const today = todayNairobiIso();
  const defaultWeekEnd = lastWednesday(today);
  const defaultWeekStart = weekStartFor(defaultWeekEnd);
  const weekStart = sp.get("weekStart") && /^\d{4}-\d{2}-\d{2}$/.test(sp.get("weekStart")!)
    ? sp.get("weekStart")!
    : defaultWeekStart;
  const weekEnd = addDaysIso(weekStart, 4);

  const db = getDb(env.DB);
  const [{ values: settings }, allObs, allDaily, allActions, allWeekly] = await Promise.all([
    getAllSettings(env.DB),
    db.select().from(observations),
    db.select().from(dailyReports),
    db.select().from(actionItems),
    db.select().from(weeklyReports).orderBy(desc(weeklyReports.weekStart), desc(weeklyReports.submittedAt)),
  ]);

  const myNameLower = auth.user.name.trim().toLowerCase();
  const myEmailLower = auth.user.email.trim().toLowerCase();
  const scopeList = settings.report_scope[auth.user.name] || [auth.user.name];
  const scopeSet = new Set(scopeList.map((n) => n.trim().toLowerCase()));

  const weekObs = allObs.filter(
    (o) =>
      o.observedDate &&
      o.observedDate >= weekStart &&
      o.observedDate <= weekEnd &&
      scopeSet.has((o.observerName || "").trim().toLowerCase())
  );

  const weekDaily = allDaily.filter(
    (d) =>
      d.visitDate &&
      d.visitDate >= weekStart &&
      d.visitDate <= weekEnd &&
      (scopeSet.has((d.officerName || "").trim().toLowerCase()) ||
        (d.officerEmail || "").trim().toLowerCase() === myEmailLower)
  );

  const obsDaily = weekDaily.filter((d) => !d.isNonObservation);
  const nonObsDaily = weekDaily.filter((d) => d.isNonObservation);
  const autoNonObsOnly =
    weekObs.length === 0 && nonObsDaily.length > 0 && obsDaily.length === 0;

  const avgScorePct =
    weekObs.length > 0
      ? Math.round(
          (weekObs.reduce((s, o) => s + Number(o.percentage ?? 0), 0) / weekObs.length) * 10
        ) / 10
      : null;

  const lateBuses = obsDaily.reduce((s, d) => s + Number(d.lateBusesCount ?? 0), 0);
  const daysReported = new Set(weekDaily.map((d) => d.visitDate)).size;
  const actionsClosed = allActions.filter(
    (a) =>
      a.status === "Closed" &&
      a.closedOn &&
      a.closedOn >= weekStart &&
      a.closedOn <= weekEnd &&
      ((a.officerEmail || "").trim().toLowerCase() === myEmailLower ||
        scopeSet.has((a.officerName || "").trim().toLowerCase()))
  ).length;

  const canAll = auth.user.role === "HOD" || auth.user.role === "Education Manager";
  const visibleWeekly = canAll
    ? allWeekly
    : allWeekly.filter(
        (w) =>
          (w.officerEmail || "").trim().toLowerCase() === myEmailLower ||
          (w.officerName || "").trim().toLowerCase() === myNameLower
      );

  const schoolDays = eachDayIso(weekStart, weekEnd).filter((d) =>
    isSchoolDay(d, settings.academic_calendar?.holidays || [])
  ).length;

  const campusAgg = new Map<
    string,
    { campus: string; visits: number; lateBuses: number; lessons: number; scoreSum: number }
  >();
  const ensureCampus = (rawCampus: string | null | undefined, rawSec: string | null | undefined) => {
    const key = normalizeCampus(rawCampus, rawSec, settings.campuses);
    let row = campusAgg.get(key);
    if (!row) {
      row = { campus: key, visits: 0, lateBuses: 0, lessons: 0, scoreSum: 0 };
      campusAgg.set(key, row);
    }
    return row;
  };
  for (const d of weekDaily) {
    const row = ensureCampus(d.campus, d.sectionVisited || d.section);
    row.visits += 1;
    if (!d.isNonObservation) {
      row.lateBuses += Number(d.lateBusesCount ?? 0);
    }
  }
  for (const o of weekObs) {
    const row = ensureCampus(o.campus, o.section);
    row.lessons += 1;
    row.scoreSum += Number(o.percentage ?? 0);
  }
  const campusRows = Array.from(campusAgg.values())
    .map((r) => ({
      campus: r.campus,
      visits: r.visits,
      lateBuses: r.lateBuses,
      lessons: r.lessons,
      avgScorePct: r.lessons > 0 ? Math.round((r.scoreSum / r.lessons) * 10) / 10 : null,
    }))
    .sort((a, b) => b.lessons - a.lessons || b.visits - a.visits || a.campus.localeCompare(b.campus));

  const openItems = allActions
    .filter(
      (a) =>
        (a.status || "Open") !== "Closed" &&
        ((a.officerEmail || "").trim().toLowerCase() === myEmailLower ||
          scopeSet.has((a.officerName || "").trim().toLowerCase()))
    )
    .map((a) => {
      const { ageDays, overdue } = computeActionOverdue(
        a,
        today,
        settings.thresholds?.actionOverdueDays ?? 14
      );
      return {
        id: a.id,
        issueTitle: a.issueTitle || a.issue || "Action item",
        campus: a.campus || "",
        category: a.category || "",
        priority: a.priority || "Medium",
        ageDays,
        overdue,
      };
    })
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || b.ageDays - a.ageDays)
    .slice(0, 15);

  const visitedCampusNames = campusRows.filter((r) => r.visits > 0).map((r) => r.campus);
  const autoOverview = autoNonObsOnly
    ? `Non-observation week (${daysReported} of ${schoolDays} school days reported across ${visitedCampusNames.join(", ") || "assigned campuses"}). ${actionsClosed} action item(s) closed this week.`
    : `Covered ${daysReported} of ${schoolDays} school days across ${visitedCampusNames.join(", ") || "assigned campuses"}. Observed ${weekObs.length} lesson(s)${avgScorePct !== null ? ` with an average score of ${avgScorePct}%` : ""}; recorded ${lateBuses} late bus(es) and closed ${actionsClosed} action item(s).`;

  const pacingNotes = weekDaily
    .map((d) => {
      const bits = [
        d.lessonPlansRating ? `Lesson plans: ${d.lessonPlansRating}` : "",
        d.schemesOfWorkRating ? `Schemes: ${d.schemesOfWorkRating}` : "",
        d.syllabusCoverage ? `Syllabus: ${d.syllabusCoverage}` : "",
        d.syllabusNotes || "",
      ].filter(Boolean);
      return bits.length > 0 ? `${d.campus || "Campus"}: ${bits.join(" · ")}` : "";
    })
    .filter(Boolean);
  const autoPacing = pacingNotes.slice(0, 6).join("\n");

  const trainingNotes = weekDaily
    .map((d) =>
      d.followUpNotes || d.activityDetails
        ? `${d.campus || "Campus"}: ${[d.activityDetails, d.followUpNotes].filter(Boolean).join(" — ")}`
        : ""
    )
    .filter(Boolean);
  const autoTraining = trainingNotes.slice(0, 6).join("\n");

  const autoCommendations = weekDaily
    .map((d) => (d.greenFlags ? `${d.campus || "Campus"}: ${d.greenFlags}` : ""))
    .filter(Boolean)
    .join("\n");

  return NextResponse.json({
    weekStart,
    weekEnd,
    categories: settings.categories,
    campuses: settings.campuses.map((c) => c.name),
    computed: {
      lessonsObserved: weekObs.length,
      avgScorePct,
      lateBuses,
      daysReported,
      schoolDays,
      actionsClosed,
      autoNonObsOnly,
      campusRows,
      openItems,
      autoOverview,
      autoPacing,
      autoTraining,
      autoCommendations,
      dailyNotes: weekDaily.map((d) => ({
        date: d.visitDate,
        campus: d.campus,
        isNonObs: Boolean(d.isNonObservation),
        notes: d.generalNotes || "",
        redFlags: d.redFlags || "",
        greenFlags: d.greenFlags || "",
      })),
    },
    reports: visibleWeekly.slice(0, 40).map((w) => ({
      ...w,
      avgScorePct: w.avgScore,
    })),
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

  const parsed = WeeklySubmitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Check the weekly report fields." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const weekEnd = addDaysIso(d.weekStart, 4);
  const nowIso = new Date().toISOString();
  const today = todayNairobiIso();
  const db = getDb(env.DB);
  const [{ values: settings }, allObs, allDaily] = await Promise.all([
    getAllSettings(env.DB),
    db.select().from(observations),
    db.select().from(dailyReports),
  ]);

  const scopeList = settings.report_scope[auth.user.name] || [auth.user.name];
  const scopeSet = new Set(scopeList.map((n) => n.trim().toLowerCase()));
  const myEmailLower = auth.user.email.trim().toLowerCase();

  const weekObs = allObs.filter(
    (o) =>
      o.observedDate &&
      o.observedDate >= d.weekStart &&
      o.observedDate <= weekEnd &&
      scopeSet.has((o.observerName || "").trim().toLowerCase())
  );
  const weekDaily = allDaily.filter(
    (dr) =>
      dr.visitDate &&
      dr.visitDate >= d.weekStart &&
      dr.visitDate <= weekEnd &&
      (scopeSet.has((dr.officerName || "").trim().toLowerCase()) ||
        (dr.officerEmail || "").trim().toLowerCase() === myEmailLower)
  );

  const avgScorePct =
    d.reportMode === "non_obs" || weekObs.length === 0
      ? null
      : Math.round(
          (weekObs.reduce((s, o) => s + Number(o.percentage ?? 0), 0) / weekObs.length) * 10
        ) / 10;

  const lateBuses =
    d.reportMode === "non_obs"
      ? null
      : weekDaily.filter((r) => !r.isNonObservation).reduce((s, r) => s + Number(r.lateBusesCount ?? 0), 0);

  const daysReported = new Set(weekDaily.map((r) => r.visitDate)).size;

  // Group new action items per category
  const fold = (cat: string, field: "issue" | "actionPlan") =>
    d.newActions
      .filter((a) => a.category === cat)
      .map((a, idx) => `${idx + 1}. ${a.campus ? `${a.campus}: ` : ""}${a[field]}`)
      .join("\n") || null;

  const existing = await db
    .select({ id: weeklyReports.id })
    .from(weeklyReports)
    .where(
      and(
        eq(weeklyReports.officerEmail, auth.user.email),
        eq(weeklyReports.weekStart, d.weekStart)
      )
    )
    .limit(1);

  const reportId = existing[0]?.id || crypto.randomUUID();
  const rowHash = `app:${reportId}:${nowIso}`;
  const statusDeadline = `${addDaysIso(weekEnd, 1)}T13:00:00+03:00`;
  const onTimeStatus = nowIso <= statusDeadline ? "On time" : "Late";

  const weeklyValues = {
    submittedAt: nowIso,
    officerName: auth.user.name,
    section: auth.user.section || "Department",
    weekStart: d.weekStart,
    weekEnd,
    lessonsObserved: d.reportMode === "non_obs" ? null : weekObs.length,
    avgScore: avgScorePct,
    lateBuses,
    operationalOverview: d.operationalOverview,
    safetyIssue: fold("Safety & Facilities", "issue"),
    safetyAction: fold("Safety & Facilities", "actionPlan"),
    academicIssue: fold("Academic Standards", "issue"),
    academicAction: fold("Academic Standards", "actionPlan"),
    curriculumIssue: fold("Curriculum Integrity", "issue"),
    curriculumAction: fold("Curriculum Integrity", "actionPlan"),
    staffingIssue: fold("Staffing & Logistics", "issue"),
    staffingAction: fold("Staffing & Logistics", "actionPlan"),
    systemicWeaknesses: d.systemicWeaknesses || null,
    trainingConducted: d.trainingConducted || null,
    recommendations: d.recommendations,
    pacingCurriculum: d.pacingCurriculum || null,
    commendations: d.commendations || null,
    officerEmail: auth.user.email,
    daysReported,
    redFlags: d.redFlags || null,
    greenFlags: d.greenFlags || null,
    status: onTimeStatus,
    reportMode: d.reportMode,
    rowHash,
    sourceSheet: "App",
    sourceRow: null,
    importedAt: nowIso,
  };

  if (existing[0]) {
    await db.update(weeklyReports).set(weeklyValues).where(eq(weeklyReports.id, reportId));
  } else {
    await db.insert(weeklyReports).values({ id: reportId, ...weeklyValues });
  }

  for (const act of d.newActions) {
    const actId = `ACT-${today.replace(/-/g, "")}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    await db.insert(actionItems).values({
      id: actId,
      createdAt: today,
      officerName: auth.user.name,
      officerEmail: auth.user.email,
      weekStart: d.weekStart,
      weekEnd,
      category: act.category,
      issue: act.issue,
      actionPlan: act.actionPlan,
      status: "Open",
      ownerName: auth.user.name,
      priority: act.priority,
      lastUpdated: nowIso,
      campus: act.campus || null,
      issueTitle: act.issueTitle || null,
      sourceType: "weekly",
      sourceRef: reportId,
      aiSuggested: "No",
      safeguarding: act.safeguarding ? "Yes" : "No",
      rowHash: `app:${actId}:${nowIso}`,
      sourceSheet: "App",
      sourceRow: null,
      importedAt: nowIso,
    });
  }

  await recordAudit(env.DB, {
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "weekly_report_saved",
    entityType: "weekly_report",
    entityId: reportId,
    newValue: {
      weekStart: d.weekStart,
      reportMode: d.reportMode,
      newActionsCount: d.newActions.length,
    },
  });

  return NextResponse.json({
    ok: true,
    id: reportId,
    message: existing[0]
      ? `Weekly report updated (${d.newActions.length} new action item(s) logged).`
      : `Weekly report saved (${d.newActions.length} new action item(s) logged).`,
  });
}
