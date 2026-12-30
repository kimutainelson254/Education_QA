import { desc, eq, gte } from "drizzle-orm";
import { getDb } from "@/db";
import {
  actionItems,
  analystReports,
  dailyReports,
  monthlyReports,
  observations,
  teachers,
  users,
  weeklyReports,
} from "@/db/schema";
import { isSchoolLeaderRole } from "@/lib/settings/defaults";
import type { SessionUser } from "@/lib/auth/session";
import { getAllSettings } from "@/lib/settings/store";
import {
  addDaysIso,
  campusMatchesScope,
  computeActionOverdue,
  computeAdjustedTargets,
  computeWatchList,
  eachDayIso,
  evaluateSchoolClosureStatus,
  HISTORICAL_OBSERVER_SECTIONS,
  inferTeachingTrackFromObservation,
  isSchoolDay,
  normalizeTeachingTrack,
  reportingUnit,
  requiredTrackForUser,
  resolveHistoricalObserverSection,
  sectionsForCampusScope,
  type SchoolClosureStatus,
  teachingTrackLabel,
  todayNairobiIso,
  weekStartFor,
} from "./rules";
import { buildUnifiedTeacherRoster } from "./teacher-tracks";
import { formatDateDMY } from "./date-format";

export type OverviewPeriod = "week" | "month" | "term" | "all";

export interface HomeOverviewData {
  period: OverviewPeriod;
  periodLabel: string;
  fromDate: string | null;
  toDate: string;
  scope: "all" | "campus" | "mine";
  campusScopeLabel: string | null;
  kpi: {
    lessons: number;
    lessonsPrev: number;
    avgScore: number | null;
    avgScorePrev: number | null;
    redFlags: number;
    redFlagsPrev: number;
    openActions: number;
    overdueActions: number;
    teachersObserved: number;
    unmatchedTeachersObserved: number;
    teachersActive: number;
    observedTrackLabel: string | null;
    unassignedTeachersCount: number;
    band: { green: number; amber: number; red: number };
    lessonsSpark: number[];
    scoreSpark: number[];
    redSpark: number[];
  };
  weeklyTrend: Array<{ label: string; avgPct: number; lessons: number }>;
  campusPerformance: Array<{
    campus: string;
    lessons: number;
    avgPct: number;
    redFlags: number;
    teachersObserved: number;
  }>;
  observerProgress: Array<{
    observer: string;
    lessons: number;
    target: number;
    avgPct: number | null;
    attainmentPct: number;
  }>;
  watchList: Array<{
    teacherName: string;
    campus: string;
    section: string;
    averagePct: number;
    observationsCount: number;
    latestDate: string;
  }>;
  urgentActions: Array<{
    id: string;
    issueTitle: string;
    issue: string;
    campus: string;
    owner: string;
    priority: string;
    ageDays: number;
    overdue: boolean;
    createdAt: string;
  }>;
  recentObservations: Array<{
    id: string;
    observedDate: string;
    teacherName: string;
    campus: string;
    observerName: string;
    observerGroup: string;
    subject: string;
    percentage: number;
    rubricPdfUrl: string | null;
  }>;
  closureStatus: SchoolClosureStatus;
  myWork: {
    weekStart: string;
    weekEnd: string;
    month: string;
    dailyDays: number;
    schoolDays: number;
    weeklyFiled: boolean;
    monthlyFiled: boolean;
    analystWeeklyUploaded: boolean;
    analystMonthlyUploaded: boolean;
    lessonsThisWeek: number;
    lessonTarget: number;
    lessonsToday: number;
    dailyTargetToday: number;
    perDayTarget: number;
    schoolDaysInWeek: number;
    holidaysInWeek: number;
    isSchoolDayToday: boolean;
  };
}

function periodBounds(period: OverviewPeriod, today: string): {
  label: string;
  from: string | null;
  prevFrom: string | null;
  prevTo: string | null;
} {
  if (period === "week") {
    const from = weekStartFor(today);
    return {
      label: "This week",
      from,
      prevFrom: addDaysIso(from, -7),
      prevTo: addDaysIso(from, -1),
    };
  }
  if (period === "month") {
    const from = `${today.slice(0, 7)}-01`;
    const prevEnd = addDaysIso(from, -1);
    const prevFrom = `${prevEnd.slice(0, 7)}-01`;
    return {
      label: "This month",
      from,
      prevFrom,
      prevTo: prevEnd,
    };
  }
  if (period === "term") {
    const from = addDaysIso(today, -89);
    return {
      label: "Last 90 days",
      from,
      prevFrom: addDaysIso(from, -90),
      prevTo: addDaysIso(from, -1),
    };
  }
  return {
    label: "All semester records",
    from: null,
    prevFrom: null,
    prevTo: null,
  };
}

export async function getHomeOverviewData(
  d1: D1Database,
  user: SessionUser,
  perms: Set<string>,
  rawPeriod?: string
): Promise<HomeOverviewData> {
  const period: OverviewPeriod =
    rawPeriod === "week" || rawPeriod === "month" || rawPeriod === "term" || rawPeriod === "all"
      ? rawPeriod
      : "all";

  const today = todayNairobiIso();
  const bounds = periodBounds(period, today);
  const canAll = perms.has("all.observations") || user.role === "HOD" || user.role === "Education Manager";
  const canSafeguarding = user.role === "HOD" || user.role === "Education Manager";
  const wsToday = weekStartFor(today);
  const weToday = addDaysIso(wsToday, 4);
  const curMonth = today.slice(0, 7);

  const db = getDb(d1);
  const [
    { values: settings },
    allObs,
    activeTeachers,
    allActions,
    allUsers,
    myDaily,
    myWeekly,
    myMonthly,
    allAnalyst,
  ] = await Promise.all([
    getAllSettings(d1),
    db
      .select({
        id: observations.id,
        observedDate: observations.observedDate,
        campus: observations.campus,
        section: observations.section,
        teacherName: observations.teacherName,
        observerName: observations.observerName,
        observerTitle: observations.observerTitle,
        percentage: observations.percentage,
        subject: observations.subject,
        lessonTitle: observations.lessonTitle,
        rubricPdfUrl: observations.rubricPdfUrl,
      })
      .from(observations)
      .orderBy(desc(observations.observedDate)),
    db
      .select({
        id: teachers.id,
        name: teachers.name,
        normalizedName: teachers.normalizedName,
        campus: teachers.campus,
        section: teachers.section,
        medium: teachers.medium,
        status: teachers.status,
        dateAdded: teachers.dateAdded,
        dateLeft: teachers.dateLeft,
        historyText: teachers.historyText,
      })
      .from(teachers),
    db
      .select({
        id: actionItems.id,
        category: actionItems.category,
        issueTitle: actionItems.issueTitle,
        issue: actionItems.issue,
        campus: actionItems.campus,
        ownerName: actionItems.ownerName,
        officerName: actionItems.officerName,
        priority: actionItems.priority,
        status: actionItems.status,
        createdAt: actionItems.createdAt,
        closedOn: actionItems.closedOn,
        dueDate: actionItems.dueDate,
        escalated: actionItems.escalated,
        safeguarding: actionItems.safeguarding,
      })
      .from(actionItems)
      .orderBy(desc(actionItems.createdAt)),
    db
      .select({
        name: users.name,
        email: users.email,
        role: users.role,
        section: users.section,
        dailyTarget: users.dailyTarget,
        status: users.status,
      })
      .from(users),
    db
      .select({ visitDate: dailyReports.visitDate, officerEmail: dailyReports.officerEmail, officerName: dailyReports.officerName })
      .from(dailyReports)
      .where(gte(dailyReports.visitDate, wsToday)),
    db
      .select({ weekStart: weeklyReports.weekStart, officerEmail: weeklyReports.officerEmail, officerName: weeklyReports.officerName })
      .from(weeklyReports)
      .where(eq(weeklyReports.weekStart, wsToday)),
    db
      .select({ month: monthlyReports.month, officerEmail: monthlyReports.officerEmail, officerName: monthlyReports.officerName })
      .from(monthlyReports)
      .where(eq(monthlyReports.month, curMonth)),
    db
      .select({
        reportType: analystReports.reportType,
        periodStart: analystReports.periodStart,
        month: analystReports.month,
      })
      .from(analystReports)
      .orderBy(desc(analystReports.uploadedAt))
      .limit(24),
  ]);

  const thresholds = settings.thresholds;
  const userNameNorm = user.name.trim().toLowerCase();
  const isCampusLeader = isSchoolLeaderRole(user.role);
  const campusScopeLabel = isCampusLeader ? (user.campusScope || "").trim() || null : null;
  const expectedTrack = requiredTrackForUser(user);

  const observerSectionByName = new Map<string, string>(
    Object.entries(HISTORICAL_OBSERVER_SECTIONS)
  );
  for (const u of allUsers) {
    const nm = u.name.trim().toLowerCase();
    const trk = normalizeTeachingTrack(u.section);
    if (nm && trk) observerSectionByName.set(nm, trk);
  }

  const unifiedRoster = buildUnifiedTeacherRoster({
    d1Teachers: activeTeachers,
    allObservations: allObs,
    usersList: allUsers,
  });
  const activeUnified = unifiedRoster.filter((t) => t.status === "Active");
  const trackByTeacherKey = new Map(activeUnified.map((t) => [t.normalizedName, t.track]));

  const scopedObs = canAll
    ? allObs
    : isCampusLeader && campusScopeLabel
      ? allObs.filter((o) => {
          if (
            !campusMatchesScope(
              o.campus,
              o.section,
              campusScopeLabel,
              settings.campuses,
              settings.new_hargeisa_units
            )
          ) {
            return false;
          }
          const tKey = (o.teacherName || "").trim().toLowerCase().replace(/\s+/g, " ");
          const knownTrack = trackByTeacherKey.get(tKey);
          if (knownTrack) return knownTrack === "English";
          const obsTrk = inferTeachingTrackFromObservation({
            subject: o.subject,
            lessonTitle: o.lessonTitle,
            observerSection: observerSectionByName.get((o.observerName || "").trim().toLowerCase()),
            observerTitle: o.observerTitle,
          });
          return obsTrk !== "Arabic" && obsTrk !== "Somali";
        })
      : allObs.filter((o) => (o.observerName || "").trim().toLowerCase() === userNameNorm);

  const campusTeachers =
    isCampusLeader && campusScopeLabel
      ? activeUnified.filter((t) =>
          campusMatchesScope(
            t.campus,
            t.section,
            campusScopeLabel,
            settings.campuses,
            settings.new_hargeisa_units
          )
        )
      : activeUnified;

  const scopedActiveTeachers = expectedTrack
    ? campusTeachers.filter((t) => t.track === expectedTrack)
    : campusTeachers;
  const unassignedTeachersCount = expectedTrack
    ? campusTeachers.filter((t) => t.track === null).length
    : 0;

  const inRange = (d: string | null) => {
    if (!d) return false;
    if (!bounds.from) return d <= today;
    return d >= bounds.from && d <= today;
  };
  const inPrevRange = (d: string | null) => {
    if (!d || !bounds.prevFrom || !bounds.prevTo) return false;
    return d >= bounds.prevFrom && d <= bounds.prevTo;
  };

  const curObs = scopedObs.filter((o) => inRange(o.observedDate));
  const prevObs = scopedObs.filter((o) => inPrevRange(o.observedDate));

  const calcAvg = (list: typeof curObs) => {
    const scored = list.filter((o) => typeof o.percentage === "number" && Number.isFinite(o.percentage));
    if (scored.length === 0) return null;
    const sum = scored.reduce((s, o) => s + Number(o.percentage || 0), 0);
    return Math.round((sum / scored.length) * 10) / 10;
  };

  const band = { green: 0, amber: 0, red: 0 };
  const activeTeacherNames = new Set(
    scopedActiveTeachers.map((t) => t.name.trim().toLowerCase()).filter(Boolean)
  );
  const teacherSeen = new Set<string>();
  const unmatchedTeacherSeen = new Set<string>();
  const campusMap = new Map<
    string,
    { campus: string; lessons: number; sumPct: number; redFlags: number; teachers: Set<string> }
  >();

  for (const o of curObs) {
    const pct = Number(o.percentage ?? 0);
    if (pct >= thresholds.greenScoreMin) band.green++;
    else if (pct > 0 && pct < thresholds.redScoreMax) band.red++;
    else band.amber++;

    if (o.teacherName) {
      const cleanTeacher = o.teacherName.trim().toLowerCase();
      if (cleanTeacher) {
        if (activeTeacherNames.has(cleanTeacher)) {
          teacherSeen.add(cleanTeacher);
        } else {
          unmatchedTeacherSeen.add(cleanTeacher);
        }
      }
    }
    const unit = reportingUnit(o.campus, o.section, settings.campuses, settings.new_hargeisa_units);
    const curC = campusMap.get(unit) || {
      campus: unit,
      lessons: 0,
      sumPct: 0,
      redFlags: 0,
      teachers: new Set<string>(),
    };
    curC.lessons++;
    curC.sumPct += pct;
    if (pct > 0 && pct < thresholds.redScoreMax) curC.redFlags++;
    if (o.teacherName) curC.teachers.add(o.teacherName.trim().toLowerCase());
    campusMap.set(unit, curC);
  }

  // Weekly trend across all scoped observations (last 8 active school weeks)
  const weekBuckets = new Map<string, { lessons: number; sum: number; red: number }>();
  for (const o of scopedObs) {
    if (!o.observedDate || !/^\d{4}-\d{2}-\d{2}$/.test(o.observedDate)) continue;
    const ws = weekStartFor(o.observedDate);
    const pct = Number(o.percentage ?? 0);
    const b = weekBuckets.get(ws) || { lessons: 0, sum: 0, red: 0 };
    b.lessons++;
    b.sum += pct;
    if (pct > 0 && pct < thresholds.redScoreMax) b.red++;
    weekBuckets.set(ws, b);
  }
  const sortedWeeks = Array.from(weekBuckets.keys()).sort().slice(-8);
  const weeklyTrend = sortedWeeks.map((ws) => {
    const b = weekBuckets.get(ws)!;
    return {
      label: formatDateDMY(ws),
      avgPct: b.lessons ? Math.round((b.sum / b.lessons) * 10) / 10 : 0,
      lessons: b.lessons,
    };
  });

  // Observer leaderboard vs holiday-adjusted daily/weekly target
  const cal = settings.academic_calendar;
  const myTargetSections =
    isCampusLeader && campusScopeLabel
      ? sectionsForCampusScope(campusScopeLabel, settings.campuses)
      : undefined;
  const closureStatus = evaluateSchoolClosureStatus({
    dateIso: today,
    calendar: cal,
    targetSections: myTargetSections,
  });
  const schoolDaysElapsedThisWeek = eachDayIso(wsToday, today < weToday ? today : weToday).filter(
    (d) => isSchoolDay(d, cal.holidays, cal, myTargetSections)
  ).length;
  const fullWeekSchoolDays = eachDayIso(wsToday, weToday).filter((d) =>
    isSchoolDay(d, cal.holidays, cal)
  ).length;
  const activeSchoolDaysInPeriod = (() => {
    if (period === "week") return Math.max(0, fullWeekSchoolDays);
    if (period === "month") {
      return Math.max(
        1,
        eachDayIso(`${today.slice(0, 7)}-01`, today).filter((d) => isSchoolDay(d, cal.holidays, cal)).length
      );
    }
    return Math.max(1, Math.min(60, Math.round(curObs.length / 6) || 15));
  })();

  const userTargetMap = new Map<string, number>();
  for (const u of allUsers) {
    const fallbackPerDay = isSchoolLeaderRole(u.role) ? 1 : thresholds.defaultDailyTarget;
    userTargetMap.set(
      u.name.trim().toLowerCase(),
      u.dailyTarget && u.dailyTarget > 0 ? u.dailyTarget : fallbackPerDay
    );
  }
  const obsByPerson = new Map<string, { observer: string; lessons: number; sum: number }>();
  for (const o of curObs) {
    const obsName = (o.observerName || "").trim() || "(Not recorded)";
    const key = obsName.toLowerCase();
    const cur = obsByPerson.get(key) || { observer: obsName, lessons: 0, sum: 0 };
    cur.lessons++;
    cur.sum += Number(o.percentage ?? 0);
    obsByPerson.set(key, cur);
  }
  const observerProgress = Array.from(obsByPerson.entries())
    .map(([key, v]) => {
      const perDay = userTargetMap.get(key) ?? thresholds.defaultDailyTarget;
      const target = Math.max(perDay > 0 && activeSchoolDaysInPeriod === 0 ? 0 : 1, perDay * activeSchoolDaysInPeriod);
      const avgPct = v.lessons ? Math.round((v.sum / v.lessons) * 10) / 10 : null;
      return {
        observer: v.observer,
        lessons: v.lessons,
        target,
        avgPct,
        attainmentPct: target > 0 ? Math.min(100, Math.round((v.lessons / target) * 100)) : 100,
      };
    })
    .sort((a, b) => b.lessons - a.lessons)
    .slice(0, 7);

  // Watch List computed across full history of observations matching Code.js 3-week rule
  const watchList = computeWatchList(
    scopedObs
      .filter((o) => o.teacherName && o.observedDate && typeof o.percentage === "number")
      .map((o) => ({
        teacherName: o.teacherName!,
        observedDate: o.observedDate!,
        percentage: Number(o.percentage!),
        campus: o.campus,
        section: o.section,
      })),
    thresholds.watchScoreMax
  )
    .filter((w) => w.onWatchList)
    .slice(0, 8);

  // Open & overdue actions
  const visibleActions = allActions.filter((a) =>
    a.safeguarding === "Yes" ? canSafeguarding : true
  );
  const openActions = visibleActions
    .filter((a) => (a.status || "Open") !== "Closed")
    .map((a) => {
      const meta = computeActionOverdue(
        {
          status: a.status,
          createdAt: a.createdAt,
          closedOn: a.closedOn,
          dueDate: a.dueDate,
        },
        today,
        thresholds.actionOverdueDays
      );
      return {
        id: a.id,
        issueTitle: a.issueTitle || a.category || "Action item",
        issue: a.issue || "",
        campus: a.campus || "Campus not set",
        owner: a.ownerName || a.officerName || "Unassigned",
        priority: a.priority || "Medium",
        ageDays: meta.ageDays,
        overdue: meta.overdue || a.escalated === "Yes",
        createdAt: a.createdAt || "",
      };
    })
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || b.ageDays - a.ageDays);

  // My Work This Week
  const myEmail = user.email.toLowerCase();
  const isMine = (rowEmail?: string | null, rowName?: string | null) =>
    (rowEmail || "").trim().toLowerCase() === myEmail ||
    (rowName || "").trim().toLowerCase() === userNameNorm;

  const dailyDaysSet = new Set(
    myDaily
      .filter(
        (r) =>
          isMine(r.officerEmail, r.officerName) &&
          r.visitDate &&
          r.visitDate >= wsToday &&
          r.visitDate <= weToday
      )
      .map((r) => r.visitDate!)
  );
  const weeklyFiled = myWeekly.some(
    (w) => isMine(w.officerEmail, w.officerName) && w.weekStart === wsToday
  );
  const monthlyFiled = myMonthly.some(
    (m) => isMine(m.officerEmail, m.officerName) && m.month === curMonth
  );
  const analystWeeklyUploaded = allAnalyst.some(
    (a) =>
      a.reportType === "Weekly" &&
      Boolean(a.periodStart && weekStartFor(a.periodStart) === wsToday)
  );
  const analystMonthlyUploaded = allAnalyst.some(
    (a) => a.reportType === "Monthly" && a.month === curMonth
  );
  const myLessonsWeek = allObs.filter(
    (o) =>
      (o.observerName || "").trim().toLowerCase() === userNameNorm &&
      o.observedDate &&
      o.observedDate >= wsToday &&
      o.observedDate <= weToday
  ).length;
  const myLessonsToday = allObs.filter(
    (o) =>
      (o.observerName || "").trim().toLowerCase() === userNameNorm &&
      o.observedDate === today
  ).length;
  const myPerDayTarget = isCampusLeader
    ? user.dailyTarget > 0
      ? user.dailyTarget
      : 1
    : user.dailyTarget || thresholds.lessonsPerDay;
  const myAdjTargets = computeAdjustedTargets({
    dailyTarget: myPerDayTarget,
    todayIso: today,
    weekStart: wsToday,
    calendar: cal,
    targetSections: myTargetSections,
  });

  const userSectionMap = new Map<string, string>(
    Object.entries(HISTORICAL_OBSERVER_SECTIONS)
  );
  for (const u of allUsers) {
    if (u.section) userSectionMap.set(u.name.trim().toLowerCase(), u.section);
  }
  const classifyGroup = (observerName: string | null, observerTitle: string | null) => {
    const key = (observerName || "").trim().toLowerCase();
    const sec = userSectionMap.get(key);
    if (sec && sec !== "Department" && sec !== "Management") return `${sec} section`;
    const histSec = resolveHistoricalObserverSection(observerName, observerTitle);
    if (histSec) return `${histSec} section`;
    const title = (observerTitle || "").toLowerCase();
    if (title.includes("principal")) return "Principals";
    if (title.includes("head")) return "Headteachers";
    if (sec === "Department") return "HOD";
    return "Other observers";
  };

  return {
    period,
    periodLabel: bounds.label,
    fromDate: bounds.from,
    toDate: today,
    scope: canAll ? "all" : isCampusLeader && campusScopeLabel ? "campus" : "mine",
    campusScopeLabel,
    kpi: {
      lessons: curObs.length,
      lessonsPrev: prevObs.length,
      avgScore: calcAvg(curObs),
      avgScorePrev: calcAvg(prevObs),
      redFlags: band.red,
      redFlagsPrev: prevObs.filter(
        (o) => Number(o.percentage ?? 0) > 0 && Number(o.percentage ?? 0) < thresholds.redScoreMax
      ).length,
      openActions: openActions.length,
      overdueActions: openActions.filter((a) => a.overdue).length,
      teachersObserved: teacherSeen.size,
      unmatchedTeachersObserved: unmatchedTeacherSeen.size,
      teachersActive: scopedActiveTeachers.length,
      observedTrackLabel: expectedTrack ? teachingTrackLabel(expectedTrack) : null,
      unassignedTeachersCount,
      band,
      lessonsSpark: weeklyTrend.map((w) => w.lessons),
      scoreSpark: weeklyTrend.map((w) => w.avgPct),
      redSpark: sortedWeeks.map((ws) => weekBuckets.get(ws)?.red ?? 0),
    },
    weeklyTrend,
    campusPerformance: Array.from(campusMap.values())
      .map((c) => ({
        campus: c.campus,
        lessons: c.lessons,
        avgPct: c.lessons ? Math.round((c.sumPct / c.lessons) * 10) / 10 : 0,
        redFlags: c.redFlags,
        teachersObserved: c.teachers.size,
      }))
      .sort((a, b) => b.avgPct - a.avgPct),
    observerProgress,
    watchList,
    urgentActions: openActions.slice(0, 6),
    recentObservations: curObs.slice(0, 24).map((o) => ({
      id: o.id,
      observedDate: o.observedDate || "",
      teacherName: o.teacherName || "Unknown",
      campus: reportingUnit(o.campus, o.section, settings.campuses, settings.new_hargeisa_units),
      observerName: o.observerName || "",
      observerGroup: classifyGroup(o.observerName, o.observerTitle),
      subject: o.subject || o.lessonTitle || "",
      percentage: Number(o.percentage ?? 0),
      rubricPdfUrl: o.rubricPdfUrl || null,
    })),
    closureStatus,
    myWork: {
      weekStart: wsToday,
      weekEnd: weToday,
      month: curMonth,
      dailyDays: dailyDaysSet.size,
      schoolDays: schoolDaysElapsedThisWeek,
      weeklyFiled,
      monthlyFiled,
      analystWeeklyUploaded,
      analystMonthlyUploaded,
      lessonsThisWeek: myLessonsWeek,
      lessonTarget: myAdjTargets.weeklyTarget,
      lessonsToday: myLessonsToday,
      dailyTargetToday: myAdjTargets.dailyTargetToday,
      perDayTarget: myAdjTargets.perDayTarget,
      schoolDaysInWeek: myAdjTargets.schoolDaysInWeek,
      holidaysInWeek: myAdjTargets.holidaysInWeek,
      isSchoolDayToday: myAdjTargets.isSchoolDayToday,
    },
  };
}
