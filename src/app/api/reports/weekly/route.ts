import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { actionItems, dailyReports, observations, users, weeklyReports } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { getAllSettings } from "@/lib/settings/store";
import {
  addDaysIso,
  computeActionOverdue,
  eachDayIso,
  evaluateSchoolClosureStatus,
  isSchoolDay,
  lastWednesday,
  normalizeCampus,
  todayNairobiIso,
  weekStartFor,
  weeklyDeadlineIso,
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
        actionTitle: z.string().trim().optional().default(""),
        issue: z.string().trim().min(5),
        actionPlan: z.string().trim().min(5),
        ownerName: z.string().trim().optional().default(""),
        dueDate: z.string().trim().optional().default(""),
        priority: z.enum(["Low", "Medium", "High"]).default("Medium"),
        safeguarding: z.boolean().default(false),
        aiSuggested: z.boolean().optional().default(false),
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
  const [{ values: settings }, allObs, allDaily, allActions, allWeekly, activeUsers] = await Promise.all([
    getAllSettings(env.DB),
    db.select().from(observations),
    db.select().from(dailyReports),
    db.select().from(actionItems),
    db.select().from(weeklyReports).orderBy(desc(weeklyReports.weekStart), desc(weeklyReports.submittedAt)),
    db
      .select({ name: users.name, dailyTarget: users.dailyTarget })
      .from(users)
      .where(eq(users.status, "Active")),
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

  const schoolDayDates = eachDayIso(weekStart, weekEnd).filter((d) =>
    isSchoolDay(d, settings.academic_calendar?.holidays || [], settings.academic_calendar)
  );
  const schoolDays = schoolDayDates.length;
  const reportedDateSet = new Set(weekDaily.map((d) => d.visitDate).filter(Boolean));
  const missingDays = schoolDayDates.filter((d) => d <= today && !reportedDateSet.has(d));

  const perDayTarget = settings.thresholds?.lessonsPerDay ?? 3;
  const scopedDailyTarget =
    activeUsers
      .filter((u) => scopeSet.has((u.name || "").trim().toLowerCase()))
      .reduce((sum, u) => sum + Number(u.dailyTarget ?? perDayTarget), 0) || perDayTarget;
  const lessonsTarget = Math.max(0, schoolDays * scopedDailyTarget);
  const deadlineIso = weeklyDeadlineIso(weekEnd);
  const owners = Array.from(
    new Set([auth.user.name, ...activeUsers.map((u) => u.name).filter(Boolean)])
  ).sort();
  const actionOverdueDays = settings.thresholds?.actionOverdueDays ?? 14;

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
        a.weekStart !== weekStart &&
        ((a.officerEmail || "").trim().toLowerCase() === myEmailLower ||
          scopeSet.has((a.officerName || "").trim().toLowerCase()))
    )
    .map((a) => {
      const { ageDays, overdue } = computeActionOverdue(a, today, actionOverdueDays);
      return {
        id: a.id,
        weekEnd: a.weekEnd || "",
        issueTitle: a.issueTitle || a.issue || "Action item",
        issue: a.issue || "",
        actionPlan: a.actionPlan || "",
        ownerName: a.ownerName || auth.user.name,
        dueDate: a.dueDate || "",
        campus: a.campus || "",
        category: a.category || "",
        priority: a.priority || "Medium",
        ageDays,
        overdue,
      };
    })
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || b.ageDays - a.ageDays)
    .slice(0, 20);

  const fmtShortDate = (iso: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : iso;

  const dedupeFlags = (field: "redFlags" | "greenFlags") => {
    const grouped = new Map<string, { label: string; campus: string; dates: Set<string> }>();
    for (const d of weekDaily) {
      const raw = String(d[field] || "").trim();
      if (!raw || /^none( logged| reported)?\.?$/i.test(raw)) continue;
      const campus = normalizeCampus(d.campus, d.sectionVisited || d.section, settings.campuses);
      for (const line of raw.split(/\r?\n|;/).map((s) => s.replace(/^[-•*]\s*/, "").trim()).filter(Boolean)) {
        const key = `${campus.toLowerCase()}|${line.toLowerCase().replace(/\s+/g, " ")}`;
        const entry = grouped.get(key) || { label: line, campus, dates: new Set<string>() };
        if (d.visitDate) entry.dates.add(d.visitDate);
        grouped.set(key, entry);
      }
    }
    const items = Array.from(grouped.values()).map((g) => {
      const dateStr = Array.from(g.dates).sort().map(fmtShortDate).join(", ");
      return `- ${g.campus}: ${g.label}${dateStr ? ` (${dateStr})` : ""}`;
    });
    return { text: items.join("\n"), count: items.length };
  };

  const redDeduped = dedupeFlags("redFlags");
  const greenDeduped = dedupeFlags("greenFlags");

  interface SuggestedActionOut {
    category: string;
    campus: string;
    issueTitle: string;
    actionTitle: string;
    issue: string;
    actionPlan: string;
    ownerName: string;
    dueDate: string;
    priority: "Low" | "Medium" | "High";
    safeguarding: boolean;
    aiSuggested: boolean;
  }

  const suggestedActions: SuggestedActionOut[] = [];
  const pushSuggested = (
    cat: string,
    campus: string,
    issueTitle: string,
    actionTitle: string,
    issue: string,
    actionPlan: string,
    priority: "Low" | "Medium" | "High",
    safeguarding = false
  ) => {
    const sevDays = priority === "High" ? 7 : priority === "Low" ? 21 : 14;
    suggestedActions.push({
      category: cat,
      campus,
      issueTitle,
      actionTitle,
      issue,
      actionPlan,
      ownerName: auth.user.name,
      dueDate: addDaysIso(weekEnd, sevDays),
      priority,
      safeguarding,
      aiSuggested: true,
    });
  };

  const byCampusDaily = new Map<string, typeof weekDaily>();
  for (const d of weekDaily) {
    const cName = normalizeCampus(d.campus, d.sectionVisited || d.section, settings.campuses);
    const list = byCampusDaily.get(cName) || [];
    list.push(d);
    byCampusDaily.set(cName, list);
  }
  const redThreshold = settings.thresholds?.redScoreMax ?? 50;

  for (const [cName, rows] of Array.from(byCampusDaily.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
    const poorCleanDates = rows.filter((r) => r.cleanliness === "Poor").map((r) => fmtShortDate(r.visitDate || ""));
    if (poorCleanDates.length > 0) {
      pushSuggested(
        "Safety & Facilities",
        cName,
        "Campus cleanliness standards",
        "Improve daily cleaning checks",
        `Cleanliness was rated Poor on ${poorCleanDates.join(", ")}.`,
        "Headteacher and operations staff to enforce morning and post-break cleaning checklists and inspect washrooms/corridors daily.",
        "Medium"
      );
    }

    const unsupDetails = rows
      .flatMap((r) => {
        const dt = fmtShortDate(r.visitDate || "");
        const slots = [
          r.snackSupervised === "No" ? `snack (${dt})` : "",
          r.lunchSupervised === "No" ? `lunch (${dt})` : "",
          r.homeTimeSupervised === "No" ? `home time (${dt})` : "",
        ].filter(Boolean);
        return slots;
      });
    if (unsupDetails.length > 0) {
      pushSuggested(
        "Safety & Facilities",
        cName,
        "Unsupervised learner breaks",
        "Reinforce duty rota coverage",
        `Break or home-time supervision gaps noted at ${unsupDetails.join(", ")}.`,
        "Headteacher to verify duty-roster handovers 10 minutes before each break and confirm active teacher presence at gates and play areas.",
        "High"
      );
    }

    const lateTotal = rows.filter((r) => !r.isNonObservation).reduce((s, r) => s + Number(r.lateBusesCount ?? 0), 0);
    if (lateTotal > 0) {
      pushSuggested(
        "Staffing & Logistics",
        cName,
        "Late school transport arrivals",
        "Review bus dispatch timing",
        `${lateTotal} late bus arrival(s) recorded this week affecting morning settlement.`,
        "Transport coordinator and Headteacher to audit early pick-up routes and agree earlier departure cut-offs with drivers.",
        lateTotal >= 3 ? "High" : "Medium"
      );
    }

    const poorBook = rows.filter((r) => r.bookScrutiny === "Poor").map((r) => fmtShortDate(r.visitDate || ""));
    if (poorBook.length > 0) {
      pushSuggested(
        "Academic Standards",
        cName,
        "Learner book scrutiny gaps",
        "Enforce marking follow-up",
        `Book scrutiny was rated Poor on ${poorBook.join(", ")}.`,
        "Section Head to sample books weekly and ensure timely teacher marking with constructive written feedback.",
        "Medium"
      );
    }

    const poorFollow = rows.filter((r) => r.followUpRating === "Poor").map((r) => fmtShortDate(r.visitDate || ""));
    if (poorFollow.length > 0) {
      pushSuggested(
        "Academic Standards",
        cName,
        "Slow follow-up on coaching",
        "Verify coaching action closure",
        `Follow-up on previous QA recommendations was rated Poor on ${poorFollow.join(", ")}.`,
        "Headteacher and Section Head to conduct focused 5-day follow-up drop-ins for teachers with pending feedback.",
        "Medium"
      );
    }

    const poorPlans = rows.filter((r) => r.lessonPlansRating === "Poor").map((r) => fmtShortDate(r.visitDate || ""));
    if (poorPlans.length > 0) {
      pushSuggested(
        "Curriculum Integrity",
        cName,
        "Missing or incomplete lesson plans",
        "Weekly lesson plan vetting",
        `Lesson plans were rated Poor on ${poorPlans.join(", ")}.`,
        "Section Head to vet weekly lesson plans every Thursday before lessons begin.",
        "Medium"
      );
    }

    const poorSchemes = rows.filter((r) => r.schemesOfWorkRating === "Poor").map((r) => fmtShortDate(r.visitDate || ""));
    if (poorSchemes.length > 0) {
      pushSuggested(
        "Curriculum Integrity",
        cName,
        "Schemes of work alignment",
        "Audit schemes of work",
        `Schemes of work were rated Poor on ${poorSchemes.join(", ")}.`,
        "Section Head to reconcile termly schemes of work with weekly teaching plans across affected classes.",
        "Medium"
      );
    }

    const poorSyllabus = rows.filter((r) => r.syllabusCoverage === "Poor").map((r) => fmtShortDate(r.visitDate || ""));
    if (poorSyllabus.length > 0) {
      pushSuggested(
        "Curriculum Integrity",
        cName,
        "Syllabus pacing behind schedule",
        "Create catch-up pacing plan",
        `Syllabus coverage was rated Poor on ${poorSyllabus.join(", ")}.`,
        "Subject teachers and Section Head to prepare a targeted catch-up pacing schedule and monitor weekly progress.",
        "Medium"
      );
    }

    const absentRows = rows.filter((r) => String(r.teachersAbsentText || "").trim().length > 0);
    if (absentRows.length > 0) {
      pushSuggested(
        "Staffing & Logistics",
        cName,
        "Teacher absences & cover",
        "Track cover & attendance",
        `Teacher absence logged on ${absentRows.map((r) => fmtShortDate(r.visitDate || "")).join(", ")}: ${absentRows.map((r) => r.teachersAbsentText).join("; ")}`.slice(0, 260),
        "Headteacher to verify cover arrangements in the morning register and follow up on recurring absences.",
        absentRows.length > 1 ? "Medium" : "Low"
      );
    }
  }

  const lowObs = weekObs.filter((o) => Number(o.percentage ?? 100) < redThreshold);
  if (lowObs.length > 0) {
    const lowCampuses = Array.from(
      new Set(lowObs.map((o) => normalizeCampus(o.campus, o.section, settings.campuses)))
    ).join(", ");
    pushSuggested(
      "Academic Standards",
      lowCampuses || "Cross-campus",
      "Low observation scores (<50%)",
      "Targeted instructional coaching",
      `${lowObs.length} lesson observation(s) scored below ${redThreshold}% during the week.`,
      "QUASO and Section Head to pair affected teachers with peer mentors, model core lesson stages, and schedule a re-observation within 10 school days.",
      lowObs.length > 1 ? "High" : "Medium"
    );
  }

  const visitedCampusNames = campusRows.filter((r) => r.visits > 0).map((r) => r.campus);
  const autoOverview = autoNonObsOnly
    ? `Non-observation week (${daysReported} of ${schoolDays} school days reported across ${visitedCampusNames.join(", ") || "assigned campuses"}). ${actionsClosed} action item(s) closed this week.`
    : `Covered ${daysReported} of ${schoolDays} school days across ${visitedCampusNames.join(", ") || "assigned campuses"}. Observed ${weekObs.length} of ${lessonsTarget} target lesson(s)${avgScorePct !== null ? ` with an average score of ${avgScorePct}%` : ""}; recorded ${lateBuses} late bus(es) and closed ${actionsClosed} action item(s).`;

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

  const autoWeaknesses =
    suggestedActions.length > 0
      ? suggestedActions.slice(0, 5).map((s) => `- ${s.issueTitle} (${s.campus}): ${s.issue}`).join("\n")
      : "";

  const autoRecommendations =
    suggestedActions.length > 0
      ? `Priority follow-ups for next week: ${Array.from(new Set(suggestedActions.map((s) => s.actionTitle.toLowerCase()))).slice(0, 5).join("; ")}.`
      : "";

  const autoCommendations = greenDeduped.text;

  const closureStatus = evaluateSchoolClosureStatus({
    dateIso: today,
    calendar: settings.academic_calendar,
  });
  const effectiveDeadlineIso =
    schoolDays === 0 || closureStatus.isClosed ? "" : deadlineIso;

  return NextResponse.json({
    weekStart,
    weekEnd,
    deadlineIso: effectiveDeadlineIso,
    closureStatus,
    weekSchoolDays: schoolDays,
    actionOverdueDays,
    categories: settings.categories,
    campuses: settings.campuses.map((c) => c.name),
    owners,
    computed: {
      lessonsObserved: weekObs.length,
      lessonsTarget,
      avgScorePct,
      lateBuses,
      daysReported,
      schoolDays,
      missingDays,
      actionsClosed,
      autoNonObsOnly,
      campusRows,
      openItems,
      suggestedActions,
      redFlagCount: redDeduped.count,
      greenFlagCount: greenDeduped.count,
      autoRed: redDeduped.text,
      autoGreen: greenDeduped.text,
      autoOverview,
      autoWeaknesses,
      autoRecommendations,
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
      ownerName: act.ownerName || auth.user.name,
      dueDate: act.dueDate || null,
      priority: act.priority,
      lastUpdated: nowIso,
      campus: act.campus || null,
      issueTitle: act.issueTitle || null,
      actionTitle: act.actionTitle || null,
      sourceType: "weekly",
      sourceRef: reportId,
      aiSuggested: act.aiSuggested ? "Yes" : "No",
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
