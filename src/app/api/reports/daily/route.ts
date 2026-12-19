import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { dailyReports, observations } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { getAllSettings } from "@/lib/settings/store";
import {
  dailyDeadlineIso,
  evaluateSchoolClosureStatus,
  isSchoolDay,
  todayNairobiIso,
} from "@/lib/qa/rules";

const RATING_OPTIONS = ["Good", "Fair", "Poor"] as const;
const YN_OPTIONS = ["Yes", "No", "N/A"] as const;
const DOMAIN_OPTIONS = ["Not Checked", "Good", "Fair", "Poor"] as const;

const ObservationDailySchema = z.object({
  mode: z.literal("observation"),
  visitDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid visit date."),
  campus: z.string().trim().min(1, "Select the campus visited."),
  sectionVisited: z.string().trim().min(1, "Select the section visited."),
  reportingTime: z.string().trim().min(1, "Enter your reporting time."),
  lateBuses: z
    .array(
      z.object({
        bus: z.string().trim().max(20),
        time: z.string().trim().regex(/^\d{1,2}:\d{2}$/, "Each late bus needs an HH:MM arrival time."),
      })
    )
    .optional()
    .default([]),
  arrivalComments: z.string().trim().optional().default(""),
  routineType: z.string().trim().optional().default("Not Recorded"),
  routineStart: z.string().trim().optional().default(""),
  routineEnd: z.string().trim().optional().default(""),
  lessonsBegan: z.string().trim().optional().default(""),
  routineComments: z.string().trim().optional().default(""),
  cleanliness: z.enum(RATING_OPTIONS, { error: "Rate school cleanliness." }),
  envComments: z.string().trim().optional().default(""),
  snackBreak: z.enum(YN_OPTIONS, { error: "Answer snack break supervision (or N/A)." }),
  lunchBreak: z.enum(YN_OPTIONS, { error: "Answer lunch break supervision (or N/A)." }),
  homeTime: z.enum(YN_OPTIONS, { error: "Answer home time supervision (or N/A)." }),
  breaksComments: z.string().trim().optional().default(""),
  schoolActivity: z.string().trim().min(1, "Choose the school activity (None if nothing special occurred)."),
  activityDetails: z.string().trim().optional().default(""),
  lessonReason: z.string().trim().optional().default(""),
  generalNotes: z.string().trim().optional().default(""),
  bookRating: z.enum(DOMAIN_OPTIONS).optional().default("Not Checked"),
  bookNote: z.string().trim().optional().default(""),
  plansRating: z.enum(DOMAIN_OPTIONS).optional().default("Not Checked"),
  plansNote: z.string().trim().optional().default(""),
  schemesRating: z.enum(DOMAIN_OPTIONS).optional().default("Not Checked"),
  schemesNote: z.string().trim().optional().default(""),
  syllabusRating: z.enum(DOMAIN_OPTIONS).optional().default("Not Checked"),
  syllabusNote: z.string().trim().optional().default(""),
  followRating: z.enum(DOMAIN_OPTIONS).optional().default("Not Checked"),
  followNote: z.string().trim().optional().default(""),
  teachersAbsent: z.string().trim().optional().default(""),
  redFlags: z.string().trim().optional().default(""),
  greenFlags: z.string().trim().optional().default(""),
});

const NonObsDailySchema = z.object({
  mode: z.literal("non_observation"),
  visitDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid visit date."),
  reportingTime: z.string().trim().min(1, "Enter your reporting time."),
  campuses: z.array(z.string().trim().min(1)).min(1, "Select at least one campus visited."),
  reportText: z.string().trim().min(10, "Enter campus visit notes (at least 10 characters)."),
});

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  const canReports =
    auth.perms.has("reports") || auth.perms.has("tracker") || auth.user.role === "HOD";
  if (!canReports) {
    return NextResponse.json(
      { error: "Your role cannot view or submit daily reports." },
      { status: 403 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const pullDate = sp.get("pullDate");
  const db = getDb(env.DB);
  const myNameLower = auth.user.name.trim().toLowerCase();
  const myEmailLower = auth.user.email.trim().toLowerCase();

  if (pullDate && /^\d{4}-\d{2}-\d{2}$/.test(pullDate)) {
    const obsRows = await db
      .select()
      .from(observations)
      .where(eq(observations.observedDate, pullDate));
    const mine = obsRows.filter(
      (o) => (o.observerName || "").trim().toLowerCase() === myNameLower
    );
    return NextResponse.json({
      date: pullDate,
      count: mine.length,
      observations: mine.map((o) => ({
        id: o.id,
        teacherName: o.teacherName,
        campus: o.campus,
        section: o.section,
        subject: o.subject,
        className: o.className,
        percentage: o.percentage,
        remarks: o.generalRemarks,
        rubricPdfUrl: o.rubricPdfUrl,
      })),
    });
  }

  const [{ values: settings }, allRows] = await Promise.all([
    getAllSettings(env.DB),
    db
      .select()
      .from(dailyReports)
      .orderBy(desc(dailyReports.visitDate), desc(dailyReports.submittedAt))
      .limit(120),
  ]);

  const canAll = auth.user.role === "HOD" || auth.user.role === "Education Manager";
  const rows = canAll
    ? allRows
    : allRows.filter(
        (r) =>
          (r.officerEmail || "").trim().toLowerCase() === myEmailLower ||
          (r.officerName || "").trim().toLowerCase() === myNameLower
      );

  const today = todayNairobiIso();
  const closureStatus = evaluateSchoolClosureStatus({
    dateIso: today,
    calendar: settings.academic_calendar,
  });
  const isSchoolDayToday = isSchoolDay(
    today,
    settings.academic_calendar?.holidays || [],
    settings.academic_calendar
  );
  return NextResponse.json({
    today,
    deadlineIso: closureStatus.isClosed || !isSchoolDayToday ? "" : dailyDeadlineIso(today),
    closureStatus,
    isSchoolDayToday,
    currentUser: {
      name: auth.user.name,
      role: auth.user.role,
    },
    dailyTarget: auth.user.dailyTarget || settings.thresholds.lessonsPerDay || 3,
    campuses: settings.campuses,
    sections: settings.sections,
    reports: rows,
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

  const mode = (body as { mode?: string })?.mode;
  const db = getDb(env.DB);
  const nowIso = new Date().toISOString();
  const [{ values: settings }] = await Promise.all([getAllSettings(env.DB)]);
  const dailyTarget = auth.user.dailyTarget || settings.thresholds.lessonsPerDay || 3;

  if (mode === "non_observation") {
    const parsed = NonObsDailySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Check the highlighted fields." },
        { status: 400 }
      );
    }
    const d = parsed.data;
    const campusLabel = d.campuses.join(", ");
    const existing = await db
      .select({ id: dailyReports.id })
      .from(dailyReports)
      .where(
        and(
          eq(dailyReports.officerEmail, auth.user.email),
          eq(dailyReports.visitDate, d.visitDate),
          eq(dailyReports.campus, campusLabel),
          eq(dailyReports.isNonObservation, true)
        )
      )
      .limit(1);

    const recordId = existing[0]?.id || crypto.randomUUID();
    const rowHash = `app:${recordId}:${nowIso}`;

    if (existing[0]) {
      await db
        .update(dailyReports)
        .set({
          submittedAt: nowIso,
          reportingTime: d.reportingTime,
          generalNotes: d.reportText,
          rowHash,
        })
        .where(eq(dailyReports.id, recordId));
    } else {
      await db.insert(dailyReports).values({
        id: recordId,
        submittedAt: nowIso,
        officerName: auth.user.name,
        section: auth.user.section || "Department",
        campus: campusLabel,
        sectionVisited: "Non-observation visit",
        visitDate: d.visitDate,
        reportingTime: d.reportingTime,
        generalNotes: d.reportText,
        officerEmail: auth.user.email,
        isNonObservation: true,
        rowHash,
        sourceSheet: "App",
        sourceRow: null,
        importedAt: nowIso,
      });
    }

    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "daily_report_saved",
      entityType: "daily_report",
      entityId: recordId,
      newValue: { mode: "non_observation", visitDate: d.visitDate, campus: campusLabel },
    });

    return NextResponse.json({
      ok: true,
      id: recordId,
      updated: Boolean(existing[0]),
      message: existing[0]
        ? "Non-observation campus visit updated."
        : "Non-observation campus visit saved.",
    });
  }

  const parsed = ObservationDailySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Check the highlighted fields." },
      { status: 400 }
    );
  }
  const d = parsed.data;

  // Match Code.js L846-848: count observations on visitDate and enforce reason if < dailyTarget
  const obsOnDate = await db
    .select()
    .from(observations)
    .where(eq(observations.observedDate, d.visitDate));
  const myObs = obsOnDate.filter(
    (o) => (o.observerName || "").trim().toLowerCase() === auth.user.name.trim().toLowerCase()
  );

  if (myObs.length < dailyTarget && !d.lessonReason) {
    return NextResponse.json(
      {
        error: `Fewer lessons (${myObs.length}) than your daily target (${dailyTarget}) were observed on ${d.visitDate}. Explain why under "Reason (< target lessons)" before submitting.`,
      },
      { status: 400 }
    );
  }

  const busesText = d.lateBuses
    .filter((b) => b.bus)
    .map((b) => `${b.bus} (${b.time})`)
    .join("; ");
  const teachersText = myObs
    .map((o) => `${o.teacherName} (${o.percentage ?? 0}%)`)
    .join("; ");
  const rubricText = myObs
    .filter((o) => o.rubricPdfUrl)
    .map((o) => `${o.teacherName}: ${o.rubricPdfUrl}`)
    .join("\n");

  const existing = await db
    .select({ id: dailyReports.id })
    .from(dailyReports)
    .where(
      and(
        eq(dailyReports.officerEmail, auth.user.email),
        eq(dailyReports.visitDate, d.visitDate),
        eq(dailyReports.campus, d.campus),
        eq(dailyReports.sectionVisited, d.sectionVisited),
        eq(dailyReports.isNonObservation, false)
      )
    )
    .limit(1);

  const recordId = existing[0]?.id || crypto.randomUUID();
  const rowHash = `app:${recordId}:${nowIso}`;

  const payload = {
    submittedAt: nowIso,
    officerName: auth.user.name,
    section: auth.user.section || "Department",
    campus: d.campus,
    sectionVisited: d.sectionVisited,
    visitDate: d.visitDate,
    reportingTime: d.reportingTime,
    lateBusesCount: d.lateBuses.filter((b) => b.bus).length,
    lateBusesText: busesText || null,
    arrivalComments: d.arrivalComments || null,
    routineType: d.routineType || null,
    routineStart: d.routineStart || null,
    routineEnd: d.routineEnd || null,
    lessonsBegan: d.lessonsBegan || null,
    routineComments: d.routineComments || null,
    cleanliness: d.cleanliness,
    environmentComments: d.envComments || null,
    snackSupervised: d.snackBreak,
    lunchSupervised: d.lunchBreak,
    homeTimeSupervised: d.homeTime,
    breaksComments: d.breaksComments || null,
    schoolActivity: d.schoolActivity,
    activityDetails: d.activityDetails || null,
    fewerLessonsReason: d.lessonReason || null,
    generalNotes: d.generalNotes || null,
    officerEmail: auth.user.email,
    lessonsObserved: myObs.length,
    teachersObservedText: teachersText || null,
    rubricLinksText: rubricText || null,
    bookScrutiny: d.bookRating,
    bookScrutinyNotes: d.bookNote || null,
    lessonPlansRating: d.plansRating,
    lessonPlansNotes: d.plansNote || null,
    schemesOfWorkRating: d.schemesRating,
    schemesOfWorkNotes: d.schemesNote || null,
    syllabusCoverage: d.syllabusRating,
    syllabusNotes: d.syllabusNote || null,
    followUpRating: d.followRating,
    followUpNotes: d.followNote || null,
    redFlags: d.redFlags || null,
    greenFlags: d.greenFlags || null,
    teachersAbsentText: d.teachersAbsent || null,
    isNonObservation: false,
    rowHash,
    sourceSheet: "App",
    sourceRow: null,
    importedAt: nowIso,
  };

  if (existing[0]) {
    await db.update(dailyReports).set(payload).where(eq(dailyReports.id, recordId));
  } else {
    await db.insert(dailyReports).values({ id: recordId, ...payload });
  }

  await recordAudit(env.DB, {
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "daily_report_saved",
    entityType: "daily_report",
    entityId: recordId,
    newValue: {
      mode: "observation",
      visitDate: d.visitDate,
      campus: d.campus,
      sectionVisited: d.sectionVisited,
      lessonsObserved: myObs.length,
    },
  });

  return NextResponse.json({
    ok: true,
    id: recordId,
    updated: Boolean(existing[0]),
    message: existing[0]
      ? "Daily report updated."
      : "Daily report saved.",
  });
}
