import { NextRequest, NextResponse } from "next/server";
import { and, eq, gte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { observationDetails, observations, storedFileChunks, storedFiles, teachers, workplanMonthActivities } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { isSchoolLeaderRole } from "@/lib/settings/defaults";
import { getAllSettings } from "@/lib/settings/store";
import {
  campusMatchesScope,
  computeAdjustedTargets,
  sectionsForCampusScope,
  todayNairobiIso,
  weekStartFor,
} from "@/lib/qa/rules";
import { getRotationalElmCode, normalizeTeacherLookupKey, validateTwoPartTeacherName } from "@/lib/qa/app-b-rubrics";
import { queryScopedObservations } from "@/lib/qa/observations-query";
import { buildAcademicTermCatalog, resolveTermSelection } from "@/lib/qa/terms";

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  const canObserve =
    auth.user.role === "HOD" ||
    (auth.user.role !== "Data Analyst" &&
      (auth.perms.has("lesson.observation") ||
        auth.perms.has("all.observations") ||
        auth.user.role === "Education Manager"));
  if (!canObserve) {
    return NextResponse.json(
      { error: "Your account does not have permission to view lesson observations." },
      { status: 403 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const detailId = sp.get("detailId");
  const db = getDb(env.DB);
  const canAll =
    auth.perms.has("all.observations") ||
    auth.user.role === "HOD" ||
    auth.user.role === "Education Manager";
  const isCampusLeader = isSchoolLeaderRole(auth.user.role);
  const campusScope = isCampusLeader ? (auth.user.campusScope || "").trim() : "";

  // Rubric indicator breakdown drawer lookup
  if (detailId) {
    const [{ values: settings }, headerRows, details] = await Promise.all([
      getAllSettings(env.DB),
      db
        .select({
          id: observations.id,
          observedDate: observations.observedDate,
          timeIn: observations.timeIn,
          timeOut: observations.timeOut,
          teacherName: observations.teacherName,
          campus: observations.campus,
          section: observations.section,
          observerName: observations.observerName,
          observerTitle: observations.observerTitle,
          observationType: observations.observationType,
          rubric: observations.rubric,
          subject: observations.subject,
          className: observations.className,
          lessonTitle: observations.lessonTitle,
          learnersCount: observations.learnersCount,
          scoreEarned: observations.scoreEarned,
          scorePossible: observations.scorePossible,
          percentage: observations.percentage,
          generalRemarks: observations.generalRemarks,
          rubricPdfUrl: observations.rubricPdfUrl,
        })
        .from(observations)
        .where(eq(observations.id, detailId))
        .limit(1),
      db
        .select({
          id: observationDetails.id,
          domain: observationDetails.domain,
          indicator: observationDetails.indicator,
          score: observationDetails.score,
          status: observationDetails.status,
          remark: observationDetails.remark,
        })
        .from(observationDetails)
        .where(eq(observationDetails.observationId, detailId)),
    ]);
    const header = headerRows[0];
    if (!header) {
      return NextResponse.json({ error: "Observation not found." }, { status: 404 });
    }
    const isSelfHeader =
      (header.observerName || "").trim().toLowerCase() === auth.user.name.trim().toLowerCase();
    const isCampusHeader =
      isCampusLeader &&
      campusScope &&
      campusMatchesScope(
        header.campus,
        header.section,
        campusScope,
        settings.campuses,
        settings.new_hargeisa_units
      );
    if (!canAll && !isSelfHeader && !isCampusHeader) {
      return NextResponse.json(
        { error: "You can only view rubric breakdowns for your own campus observations." },
        { status: 403 }
      );
    }

    return NextResponse.json({ observation: header, details });
  }

  const q = (sp.get("q") || "").trim();
  const campusFilter = (sp.get("campus") || "").trim();
  const band = (sp.get("band") || "").trim();
  const hasExplicitDates = sp.has("from") || sp.has("to");
  const rawFrom = (sp.get("from") || "").trim();
  const rawTo = (sp.get("to") || "").trim();
  const requestedTerm = (sp.get("term") || "").trim();
  const observerFilter = (sp.get("observer") || "").trim();
  const page = Math.max(1, Number(sp.get("page") || 1));
  const pageSize = 25;

  const today = todayNairobiIso();
  const ws = weekStartFor(today);
  const we = `${ws.slice(0, 4)}-${ws.slice(5, 7)}`;
  const endWeekYm = new Date(`${ws}T00:00:00Z`);
  endWeekYm.setUTCDate(endWeekYm.getUTCDate() + 4);
  const weMonth = endWeekYm.toISOString().slice(0, 7);
  const myNameLow = auth.user.name.trim().toLowerCase();

  const [{ values: settings }, myObsDates, weekActs] = await Promise.all([
    getAllSettings(env.DB),
    db
      .select({ observedDate: observations.observedDate })
      .from(observations)
      .where(
        and(
          sql`lower(trim(${observations.observerName})) = ${myNameLow}`,
          gte(observations.observedDate, ws)
        )
      ),
    db
      .select({
        startDate: workplanMonthActivities.startDate,
        endDate: workplanMonthActivities.endDate,
        activityType: workplanMonthActivities.activityType,
        label: workplanMonthActivities.label,
      })
      .from(workplanMonthActivities)
      .where(
        or(
          eq(workplanMonthActivities.month, we),
          eq(workplanMonthActivities.month, weMonth)
        )
      ),
  ]);

  const termCatalog = buildAcademicTermCatalog(settings.academic_calendar, today);
  const resolvedTerm =
    !hasExplicitDates && (requestedTerm || !q)
      ? resolveTermSelection(termCatalog, requestedTerm || "current")
      : resolveTermSelection(termCatalog, "all");
  const from = hasExplicitDates ? rawFrom : resolvedTerm.from || "";
  const to = hasExplicitDates ? rawTo : resolvedTerm.to || "";

  const {
    rows: filteredRows,
    campusOptions,
    observerOptions,
  } = await queryScopedObservations(db, settings, auth.user, auth.perms, {
    q,
    campus: campusFilter,
    band,
    from,
    to,
    observer: observerFilter,
  });

  // Compute current observer's holiday-adjusted daily & weekly target summary
  const perDay = isCampusLeader
    ? auth.user.dailyTarget > 0
      ? auth.user.dailyTarget
      : 1
    : auth.user.dailyTarget || settings.thresholds.lessonsPerDay;
  const targetSections =
    isCampusLeader && campusScope
      ? sectionsForCampusScope(campusScope, settings.campuses)
      : undefined;
  const adj = computeAdjustedTargets({
    dailyTarget: perDay,
    todayIso: today,
    weekStart: ws,
    calendar: settings.academic_calendar,
    targetSections,
    activities: weekActs,
  });
  const lessonsToday = myObsDates.filter((r) => r.observedDate === today).length;
  const lessonsThisWeek = myObsDates.filter(
    (r) => r.observedDate && r.observedDate >= ws && r.observedDate <= adj.weekEnd
  ).length;

  const total = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;

  return NextResponse.json({
    total,
    page: safePage,
    pageSize,
    totalPages,
    campusOptions,
    observerOptions,
    rows: filteredRows.slice(start, start + pageSize),
    term: {
      selectedId: hasExplicitDates ? "custom" : resolvedTerm.selectedId,
      defaultTermId: termCatalog.defaultTermId,
      from,
      to,
      options: termCatalog.options,
    },
    targetSummary: {
      lessonsToday,
      dailyTargetToday: adj.dailyTargetToday,
      perDayTarget: adj.perDayTarget,
      lessonsThisWeek,
      weeklyTarget: adj.weeklyTarget,
      schoolDaysInWeek: adj.schoolDaysInWeek,
      holidaysInWeek: adj.holidaysInWeek,
      isSchoolDayToday: adj.isSchoolDayToday,
      observationsPausedToday: adj.observationsPausedToday,
      pauseReason: adj.pauseReason,
      weekStart: adj.weekStart,
      weekEnd: adj.weekEnd,
    },
  });
}

const ObservationItemSchema = z.object({
  domain: z.string().trim().min(1).max(200),
  indicator: z.string().trim().min(1).max(200),
  score: z.union([z.number(), z.string()]).optional().nullable(),
  status: z.enum(["Scored", "Excluded", "Not rated"]),
  remark: z.string().max(4000).optional().default(""),
});

const SaveObservationSchema = z.object({
  id: z.string().trim().max(80).optional(),
  submittedAt: z.string().trim().max(40).optional(),
  campus: z.string().trim().min(1, "Campus is required.").max(120),
  section: z.string().trim().min(1, "Section is required.").max(80),
  teacher: z.string().trim().min(1, "Teacher is required.").max(120),
  originalTeacherName: z.string().trim().max(120).optional().default(""),
  newTeacher: z.boolean().optional().default(false),
  rubric: z.string().trim().max(40).optional().default(""),
  obsType: z.string().trim().min(1, "Observation Type is required.").max(40),
  date: z.string().trim().min(1, "Date is required.").max(20),
  timeIn: z.string().trim().regex(/^\d{2}:\d{2}$/, "Time In must be HH:MM."),
  timeOut: z.string().trim().regex(/^\d{2}:\d{2}$/, "Time Out must be HH:MM."),
  observer: z.string().trim().min(1, "Observer Name is required.").max(120),
  observerTitle: z.string().trim().min(1, "Observer Title is required.").max(80),
  subject: z.string().trim().min(1, "Subject Observed is required.").max(120),
  className: z.string().trim().min(1, "Class is required.").max(120),
  lessonTitle: z.string().trim().min(1, "Lesson Title is required.").max(300),
  learners: z.coerce.number().int().min(1, "No. of Learners must be at least 1.").max(999),
  earned: z.coerce.number().min(0).max(500),
  possible: z.coerce.number().min(0).max(500),
  percentage: z.union([z.number(), z.string()]).optional().nullable(),
  rated: z.coerce.number().int().min(0).max(100),
  excluded: z.coerce.number().int().min(0).max(100),
  notRated: z.coerce.number().int().min(0).max(100),
  general: z.string().max(8000).optional().default(""),
  items: z.array(ObservationItemSchema).min(1).max(60),
});

function parseObsDateIso(raw: string): string | null {
  const s = String(raw || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!dmy) return null;
  const dd = Number(dmy[1]);
  const mm = Number(dmy[2]);
  const yyyy = Number(dmy[3]);
  const chk = new Date(Date.UTC(yyyy, mm - 1, dd));
  if (chk.getUTCFullYear() !== yyyy || chk.getUTCMonth() !== mm - 1 || chk.getUTCDate() !== dd) {
    return null;
  }
  return `${yyyy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

export async function POST(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  const canLessonForm = auth.user.role === "HOD" || auth.perms.has("lesson.observation");
  if (!canLessonForm) {
    return NextResponse.json(
      { success: false, error: "Your account does not have permission to submit lesson observations." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = SaveObservationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || "Please complete all required fields." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const teacherCheck = validateTwoPartTeacherName(d.teacher);
  if (!teacherCheck.valid) {
    return NextResponse.json(
      { success: false, error: teacherCheck.message },
      { status: 400 }
    );
  }
  const cleanTeacherName = teacherCheck.cleanedFullName;

  const obsIsoDate = parseObsDateIso(d.date);
  if (!obsIsoDate) {
    return NextResponse.json(
      { success: false, error: "Please enter a valid Date (dd/mm/yyyy)." },
      { status: 400 }
    );
  }
  if (d.timeOut <= d.timeIn) {
    return NextResponse.json(
      { success: false, error: "Time Out must be later than Time In." },
      { status: 400 }
    );
  }

  const db = getDb(env.DB);
  const elmCode = getRotationalElmCode(obsIsoDate);
  const normTeacher = cleanTeacherName.toLowerCase();
  const normObserver = d.observer.replace(/\s+/g, " ").trim().toLowerCase();
  const normTimeIn = d.timeIn.trim().toLowerCase();

  // Duplicate guard matching App_B_Observations/Code.js (matching id OR same observer + teacher + date + timeIn)
  const existingOnDate = await db
    .select({
      id: observations.id,
      observerName: observations.observerName,
      teacherName: observations.teacherName,
      observedDate: observations.observedDate,
      timeIn: observations.timeIn,
    })
    .from(observations)
    .where(eq(observations.observedDate, obsIsoDate));

  const dupByNaturalKey = existingOnDate.find(
    (r) =>
      String(r.observerName || "").replace(/\s+/g, " ").trim().toLowerCase() === normObserver &&
      String(r.teacherName || "").replace(/\s+/g, " ").trim().toLowerCase() === normTeacher &&
      String(r.timeIn || "").trim().toLowerCase() === normTimeIn
  );
  if (dupByNaturalKey) {
    return NextResponse.json({
      success: true,
      id: dupByNaturalKey.id,
      duplicate: true,
      elmCode,
    });
  }

  const cleanId =
    d.id && /^obs_[a-z0-9_-]{4,40}$/i.test(d.id)
      ? d.id
      : `obs_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  const dupById = await db
    .select({ id: observations.id })
    .from(observations)
    .where(eq(observations.id, cleanId))
    .limit(1);
  if (dupById[0]) {
    return NextResponse.json({
      success: true,
      id: dupById[0].id,
      duplicate: true,
      elmCode,
    });
  }

  const nowIso = new Date().toISOString();
  const todayIso = todayNairobiIso();
  const pctNum =
    d.percentage === "" || d.percentage === null || d.percentage === undefined
      ? d.possible > 0
        ? Math.round((d.earned / d.possible) * 1000) / 10
        : 0
      : Number(d.percentage);

  await db.insert(observations).values({
    id: cleanId,
    submittedAt: d.submittedAt || nowIso,
    campus: d.campus,
    section: d.section,
    teacherName: cleanTeacherName,
    rubric: d.rubric,
    observationType: d.obsType,
    observedDate: obsIsoDate,
    timeIn: d.timeIn,
    timeOut: d.timeOut,
    observerName: d.observer.replace(/\s+/g, " ").trim(),
    observerTitle: d.observerTitle,
    scoreEarned: d.earned,
    scorePossible: d.possible,
    percentage: Number.isFinite(pctNum) ? pctNum : 0,
    indicatorsRated: d.rated,
    indicatorsExcluded: d.excluded,
    indicatorsNotRated: d.notRated,
    generalRemarks: d.general,
    subject: d.subject,
    className: d.className,
    lessonTitle: d.lessonTitle,
    learnersCount: d.learners,
    rubricPdfUrl: "",
    rubricPdfFileId: null,
    rowHash: `app:obs:${cleanId}`,
    sourceSheet: "App",
    importedAt: nowIso,
  });

  // Insert observation_details in small chunks (<=3 rows * 21 cols = 63 params < D1 100-param limit)
  const detailRows = d.items.map((item, idx) => {
    const scoreNum =
      item.score === "" || item.score === null || item.score === undefined
        ? null
        : Number(item.score);
    return {
      id: `${cleanId}:d${idx}`,
      observationId: cleanId,
      observedDate: obsIsoDate,
      campus: d.campus,
      section: d.section,
      teacherName: cleanTeacherName,
      observationType: d.obsType,
      observerName: d.observer.replace(/\s+/g, " ").trim(),
      domain: item.domain,
      indicator: item.indicator,
      score: scoreNum !== null && Number.isFinite(scoreNum) ? scoreNum : null,
      status: item.status,
      remark: item.remark || "",
      subject: d.subject,
      className: d.className,
      lessonTitle: d.lessonTitle,
      learnersCount: d.learners,
      rowHash: `app:obsdet:${cleanId}:${idx}`,
      sourceSheet: "App",
      importedAt: nowIso,
    };
  });

  for (let i = 0; i < detailRows.length; i += 3) {
    await db.insert(observationDetails).values(detailRows.slice(i, i + 3));
  }

  // Progressively clean single-name / Tr.-prefixed teachers or add newly observed manual teachers
  const origRaw = d.originalTeacherName.replace(/\s+/g, " ").trim();
  const isRenameCleanup = Boolean(origRaw && origRaw.toLowerCase() !== cleanTeacherName.toLowerCase());
  if (d.newTeacher || isRenameCleanup) {
    const newKey = normalizeTeacherLookupKey(cleanTeacherName);
    const samePlace = await db
      .select()
      .from(teachers)
      .where(and(eq(teachers.campus, d.campus), eq(teachers.section, d.section)));
    const newExists = samePlace.find(
      (r) => normalizeTeacherLookupKey(r.normalizedName) === newKey
    );
    const origMatch = isRenameCleanup
      ? samePlace.find(
          (r) =>
            r.name.replace(/\s+/g, " ").trim().toLowerCase() === origRaw.toLowerCase() ||
            normalizeTeacherLookupKey(r.normalizedName) === normalizeTeacherLookupKey(origRaw)
        )
      : undefined;

    if (origMatch && !newExists) {
      const prevHist = origMatch.historyText ? `${origMatch.historyText}\n` : "";
      const aliasTag = `[alias: ${origMatch.name}]${
        origMatch.name.toLowerCase() !== origRaw.toLowerCase() ? ` [alias: ${origRaw}]` : ""
      }`;
      await db
        .update(teachers)
        .set({
          name: cleanTeacherName,
          normalizedName: newKey,
          status: "Active",
          lastUpdated: nowIso,
          updatedBy: d.observer.replace(/\s+/g, " ").trim(),
          historyText: `${prevHist}Renamed from "${origMatch.name}" to "${cleanTeacherName}" on ${todayIso} via observation cleanup ${aliasTag}`,
        })
        .where(eq(teachers.id, origMatch.id));
    } else if (!newExists && newKey) {
      const tId = crypto.randomUUID();
      await db.insert(teachers).values({
        id: tId,
        name: cleanTeacherName,
        normalizedName: newKey,
        campus: d.campus,
        section: d.section,
        status: "Active",
        dateAdded: todayIso,
        dateLeft: "",
        lastUpdated: nowIso,
        updatedBy: d.observer.replace(/\s+/g, " ").trim(),
        historyText: isRenameCleanup
          ? `Added "${cleanTeacherName}" replacing "${origRaw}" on ${todayIso} [alias: ${origRaw}]`
          : `Added via observation form on ${todayIso}`,
        rowHash: `app:teacher:${tId}`,
        sourceSheet: "App",
        importedAt: nowIso,
      });
    }
  }

  await recordAudit(env.DB, {
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "observation_submitted",
    entityType: "observation",
    entityId: cleanId,
    newValue: {
      teacher: d.teacher,
      campus: d.campus,
      section: d.section,
      date: obsIsoDate,
      observer: d.observer,
      percentage: pctNum,
    },
  });

  return NextResponse.json({
    success: true,
    id: cleanId,
    duplicate: false,
    elmCode,
  });
}

export async function DELETE(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  if (auth.user.role !== "HOD") {
    return NextResponse.json(
      { error: "Only the Head of QA (HOD) can delete observation records." },
      { status: 403 }
    );
  }

  const id = (request.nextUrl.searchParams.get("id") || "").trim();
  if (!id) {
    return NextResponse.json({ error: "Observation id is required." }, { status: 400 });
  }

  const db = getDb(env.DB);
  const rows = await db
    .select()
    .from(observations)
    .where(eq(observations.id, id))
    .limit(1);
  const existing = rows[0];
  if (!existing) {
    return NextResponse.json({ error: "Observation not found." }, { status: 404 });
  }

  await db.delete(observationDetails).where(eq(observationDetails.observationId, id));
  if (existing.rubricPdfFileId) {
    await db
      .delete(storedFileChunks)
      .where(eq(storedFileChunks.fileId, existing.rubricPdfFileId));
    await db.delete(storedFiles).where(eq(storedFiles.id, existing.rubricPdfFileId));
  }
  await db.delete(observations).where(eq(observations.id, id));

  await recordAudit(env.DB, {
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "observation_deleted",
    entityType: "observation",
    entityId: id,
    oldValue: {
      teacherName: existing.teacherName,
      campus: existing.campus,
      section: existing.section,
      observedDate: existing.observedDate,
      observerName: existing.observerName,
      percentage: existing.percentage,
    },
  });

  return NextResponse.json({ success: true, deletedId: id });
}
