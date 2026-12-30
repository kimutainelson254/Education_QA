import { NextRequest, NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { invitations, observations, observers, teachers, users } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { matchesScopedRecord, resolveUserObservationScope } from "@/lib/auth/scope";
import { getAllSettings } from "@/lib/settings/store";
import { formatDateDMY } from "@/lib/qa/date-format";
import { recomputePeriodRollups } from "@/lib/qa/rollups";
import { normalizeTeacherLookupKey } from "@/lib/qa/app-b-rubrics";
import { isSchoolLeaderRole } from "@/lib/settings/defaults";
import {
  campusMatchesScope,
  damerauEditDistance,
  eachDayIso,
  HISTORICAL_OBSERVER_SECTIONS,
  HISTORICAL_OBSERVER_TITLES,
  inferTeachingTrackFromObservation,
  isSchoolDay,
  normalizeTeachingTrack,
  reportingUnit,
  requiredTrackForUser,
  sectionsForCampusScope,
  TEACHING_TRACKS,
  teachingTrackLabel,
  todayNairobiIso,
} from "@/lib/qa/rules";
import { buildUnifiedTeacherRoster } from "@/lib/qa/teacher-tracks";
import { buildAcademicTermCatalog, resolveTermSelection } from "@/lib/qa/terms";

const MergeObserversSchema = z.object({
  action: z.literal("merge"),
  keepName: z.string().trim().min(2),
  mergeAliasName: z.string().trim().min(2),
});

const RemoveObserverSchema = z.object({
  observerName: z.string().trim().min(1),
  deleteObservations: z.boolean().optional().default(true),
});

function parseAliases(rawVal: string | null | undefined): string[] {
  if (!rawVal) return [];
  const raw = rawVal.trim();
  if (!raw) return [];
  if (raw.startsWith("[")) {
    try {
      return (JSON.parse(raw) as unknown[]).map((x) => String(x || "").trim()).filter(Boolean);
    } catch {
      return [];
    }
  }
  return raw.split(/[;,|]+/).map((s) => s.trim()).filter(Boolean);
}

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "observers");
  if ("response" in auth) return auth.response;

  const sp = request.nextUrl.searchParams;
  const campusFilter = (sp.get("campus") || "").trim();
  const observerFilter = (sp.get("observer") || "").trim();
  const hasExplicitDates = sp.has("from") || sp.has("to");
  const rawFrom = (sp.get("from") || "").trim();
  const rawTo = (sp.get("to") || "").trim();
  const requestedTerm = (sp.get("term") || "").trim();
  const today = todayNairobiIso();

  const db = getDb(env.DB);
  const [{ values: settings }, allObs, obsDirectory, rosterTeachers, activeUsers, allInvites] =
    await Promise.all([
      getAllSettings(env.DB),
      db
        .select({
          observedDate: observations.observedDate,
          campus: observations.campus,
          section: observations.section,
          teacherName: observations.teacherName,
          observerName: observations.observerName,
          observerTitle: observations.observerTitle,
          percentage: observations.percentage,
          subject: observations.subject,
          lessonTitle: observations.lessonTitle,
        })
        .from(observations),
      db
        .select({
          id: observers.id,
          name: observers.name,
          status: observers.status,
          alsoWrittenAs: observers.alsoWrittenAs,
        })
        .from(observers),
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
          name: users.name,
          email: users.email,
          role: users.role,
          section: users.section,
          sectionHead: users.sectionHead,
          dailyTarget: users.dailyTarget,
          status: users.status,
        })
        .from(users),
      db
        .select({
          name: invitations.name,
          email: invitations.email,
          role: invitations.role,
          section: invitations.section,
          sectionHead: invitations.sectionHead,
          acceptedAt: invitations.acceptedAt,
          cancelledAt: invitations.cancelledAt,
        })
        .from(invitations),
    ]);

  // Build alias -> canonical observer name map & removed observer filter
  const aliasMap = new Map<string, string>();
  const removedNames = new Set<string>();
  for (const row of obsDirectory) {
    const canon = row.name.trim();
    const isRemoved = (row.status || "Active").trim().toLowerCase() === "removed";
    if (isRemoved) removedNames.add(canon.toLowerCase());
    aliasMap.set(canon.toLowerCase(), canon);
    for (const a of parseAliases(row.alsoWrittenAs)) {
      const clean = a.toLowerCase();
      aliasMap.set(clean, canon);
      if (isRemoved) removedNames.add(clean);
    }
  }

  const scope = resolveUserObservationScope({
    user: auth.user,
    perms: auth.perms,
    usersList: activeUsers,
    invitationsList: allInvites,
    reportScope: settings.report_scope,
    aliasMap,
  });

  const isCampusLeader = isSchoolLeaderRole(auth.user.role);
  const campusScope = isCampusLeader ? (auth.user.campusScope || "").trim() : "";
  const expectedTrack = requiredTrackForUser(auth.user);

  const observerSectionByName = new Map<string, string>(
    Object.entries(HISTORICAL_OBSERVER_SECTIONS)
  );
  for (const u of activeUsers) {
    const nm = u.name.trim().toLowerCase();
    const trk = normalizeTeachingTrack(u.section);
    if (nm && trk) observerSectionByName.set(nm, trk);
    else if (nm && isSchoolLeaderRole(u.role)) observerSectionByName.set(nm, "English");
  }

  const unifiedActiveTeachers = buildUnifiedTeacherRoster({
    d1Teachers: rosterTeachers,
    allObservations: allObs,
    usersList: activeUsers,
  }).filter((t) => t.status === "Active");
  const trackByTeacherKey = new Map(
    unifiedActiveTeachers.map((t) => [normalizeTeacherLookupKey(t.name), t.track])
  );

  const cal = settings.academic_calendar;
  const termCatalog = buildAcademicTermCatalog(cal, today);
  const resolvedTerm =
    hasExplicitDates && requestedTerm === "custom"
      ? resolveTermSelection(termCatalog, "all")
      : resolveTermSelection(termCatalog, requestedTerm || "current");
  const from = hasExplicitDates ? rawFrom : resolvedTerm.from || "";
  const to = hasExplicitDates ? rawTo || today : resolvedTerm.to || today;

  // School Heads (Headteacher / Principal) see ALL observations at their campus,
  // including English Medium, Arabic QUASO, and Somali QUASO visits.
  const scopedAllObs = allObs
    .map((o) => {
      const rawObs = (o.observerName || "").trim() || "(Not recorded)";
      const canonicalObserver = aliasMap.get(rawObs.toLowerCase()) || rawObs;
      const unit = reportingUnit(o.campus, o.section, settings.campuses, settings.new_hargeisa_units);
      return {
        ...o,
        canonicalObserver,
        reportingUnit: unit,
      };
    })
    .filter((o) => !removedNames.has(o.canonicalObserver.trim().toLowerCase()))
    .filter((o) => {
      if (isCampusLeader) {
        if (!campusScope) {
          return o.canonicalObserver.trim().toLowerCase() === auth.user.name.trim().toLowerCase();
        }
        return campusMatchesScope(
          o.campus,
          o.section,
          campusScope,
          settings.campuses,
          settings.new_hargeisa_units
        );
      }
      return matchesScopedRecord(scope, {
        name: o.observerName,
        canonicalName: o.canonicalObserver,
        section: o.section,
      });
    });

  const mappedObs = scopedAllObs.filter(
    (o) => (!from || (o.observedDate && o.observedDate >= from)) && (!to || (o.observedDate && o.observedDate <= to))
  );

  const campusOptions = Array.from(new Set(scopedAllObs.map((o) => o.reportingUnit))).sort();
  const observerOptions = Array.from(new Set(scopedAllObs.map((o) => o.canonicalObserver))).sort();

  const filtered = mappedObs.filter(
    (o) =>
      (!campusFilter || o.reportingUnit === campusFilter) &&
      (!observerFilter || o.canonicalObserver === observerFilter)
  );

  // Per-observer statistics + holiday-adjusted bands
  const targetByName = new Map(
    activeUsers.map((u) => {
      const fallbackPerDay =
        isSchoolLeaderRole(u.role) ? 1 : settings.thresholds.defaultDailyTarget;
      return [
        u.name.trim().toLowerCase(),
        u.dailyTarget && u.dailyTarget > 0 ? u.dailyTarget : fallbackPerDay,
      ];
    })
  );
  const scopeTargetSections =
    isCampusLeader && campusScope
      ? sectionsForCampusScope(campusScope, settings.campuses)
      : undefined;
  const schoolDaysEnd = to && to < today ? to : today;
  const schoolDays = from
    ? Math.max(
        0,
        eachDayIso(from, schoolDaysEnd, 400).filter((d) =>
          isSchoolDay(d, cal.holidays, cal, scopeTargetSections)
        ).length
      )
    : 20;

  const byObs = new Map<
    string,
    {
      name: string;
      title: string;
      lessons: number;
      sumPct: number;
      green: number;
      amber: number;
      red: number;
      campuses: Set<string>;
      teachers: Set<string>;
      lastDate: string;
    }
  >();
  const byCampus = new Map<
    string,
    { campus: string; lessons: number; sumPct: number; green: number; amber: number; red: number }
  >();
  const bands = { green: 0, amber: 0, red: 0 };

  const obsByTeacher = new Map<
    string,
    {
      teacher: string;
      campus: string;
      section: string;
      lessons: number;
      sumPct: number;
      green: number;
      amber: number;
      red: number;
      lastDate: string;
      observers: Set<string>;
    }
  >();

  for (const o of filtered) {
    const pct = Number(o.percentage ?? 0);
    const isGreen = pct >= settings.thresholds.greenScoreMin;
    const isRed = pct > 0 && pct < settings.thresholds.redScoreMax;
    if (isGreen) bands.green++;
    else if (isRed) bands.red++;
    else bands.amber++;

    const histTitle = HISTORICAL_OBSERVER_TITLES[o.canonicalObserver.trim().toLowerCase()];
    const ob = byObs.get(o.canonicalObserver) || {
      name: o.canonicalObserver,
      title: histTitle || o.observerTitle || "",
      lessons: 0,
      sumPct: 0,
      green: 0,
      amber: 0,
      red: 0,
      campuses: new Set<string>(),
      teachers: new Set<string>(),
      lastDate: "",
    };
    ob.lessons++;
    ob.sumPct += pct;
    if (isGreen) ob.green++;
    else if (isRed) ob.red++;
    else ob.amber++;
    ob.campuses.add(o.reportingUnit);
    if (o.teacherName) ob.teachers.add(o.teacherName.trim().toLowerCase());
    if (o.observedDate && o.observedDate > ob.lastDate) ob.lastDate = o.observedDate;
    byObs.set(o.canonicalObserver, ob);

    const cp = byCampus.get(o.reportingUnit) || {
      campus: o.reportingUnit,
      lessons: 0,
      sumPct: 0,
      green: 0,
      amber: 0,
      red: 0,
    };
    cp.lessons++;
    cp.sumPct += pct;
    if (isGreen) cp.green++;
    else if (isRed) cp.red++;
    else cp.amber++;
    byCampus.set(o.reportingUnit, cp);

    const cleanTName = String(o.teacherName || "").trim();
    const tLookup = normalizeTeacherLookupKey(cleanTName);
    if (tLookup) {
      const tb = obsByTeacher.get(tLookup) || {
        teacher: cleanTName,
        campus: o.reportingUnit,
        section: o.section || "—",
        lessons: 0,
        sumPct: 0,
        green: 0,
        amber: 0,
        red: 0,
        lastDate: "",
        observers: new Set<string>(),
      };
      tb.lessons++;
      tb.sumPct += pct;
      if (isGreen) tb.green++;
      else if (isRed) tb.red++;
      else tb.amber++;
      tb.observers.add(o.canonicalObserver);
      if (o.observedDate && o.observedDate > tb.lastDate) tb.lastDate = o.observedDate;
      obsByTeacher.set(tLookup, tb);
    }
  }

  const observerStats = Array.from(byObs.values())
    .map((o) => {
      const dailyT = targetByName.get(o.name.toLowerCase()) ?? settings.thresholds.defaultDailyTarget;
      return {
        name: o.name,
        title: o.title,
        lessons: o.lessons,
        target: dailyT * schoolDays,
        avgPct: o.lessons ? Math.round((o.sumPct / o.lessons) * 10) / 10 : 0,
        green: o.green,
        amber: o.amber,
        red: o.red,
        campusesCount: o.campuses.size,
        teachersCount: o.teachers.size,
        lastDate: o.lastDate,
      };
    })
    .sort((a, b) => b.lessons - a.lessons);

  const campusStats = Array.from(byCampus.values())
    .map((c) => ({
      campus: c.campus,
      lessons: c.lessons,
      avgPct: c.lessons ? Math.round((c.sumPct / c.lessons) * 10) / 10 : 0,
      green: c.green,
      amber: c.amber,
      red: c.red,
    }))
    .sort((a, b) => b.lessons - a.lessons);

  const canViewAll = scope.mode === "all";
  const isCampusScoped = isCampusLeader && Boolean(campusScope);
  const effectiveScopeMode = isCampusScoped ? "campus" : scope.mode;
  const scopeLabel = isCampusScoped
    ? `Campus view (${campusScope})`
    : scope.mode === "all"
      ? "All observers & campuses"
      : scope.mode === "section"
        ? `Section view (${scope.sectionLabel || "Your section"})`
        : `Personal view (${auth.user.name})`;

  // Suggest close spelling duplicates via damerauEditDistance (only when viewing all)
  const suggestions: Array<{ primary: string; candidate: string }> = [];
  if (canViewAll) {
    for (let i = 0; i < observerOptions.length; i++) {
      for (let j = i + 1; j < observerOptions.length; j++) {
        const a = observerOptions[i].toLowerCase();
        const b = observerOptions[j].toLowerCase();
        if (damerauEditDistance(a, b) <= 2) {
          suggestions.push({ primary: observerOptions[i], candidate: observerOptions[j] });
        }
      }
    }
  }

  const teacherStats = Array.from(obsByTeacher.values())
    .map((t) => ({
      teacher: t.teacher,
      campus: t.campus,
      section: t.section,
      lessons: t.lessons,
      avgPct: t.lessons ? Math.round((t.sumPct / t.lessons) * 10) / 10 : 0,
      green: t.green,
      amber: t.amber,
      red: t.red,
    }))
    .sort((a, b) => b.lessons - a.lessons || b.avgPct - a.avgPct);

  const coverageTrackFilter = isCampusScoped ? null : expectedTrack;
  const canViewUnobserved = canViewAll || isCampusScoped || Boolean(expectedTrack);
  const scopedRosterForCoverage = canViewUnobserved
    ? unifiedActiveTeachers
        .filter((t) =>
          isCampusScoped
            ? campusMatchesScope(
                t.campus,
                t.section,
                campusScope,
                settings.campuses,
                settings.new_hargeisa_units
              )
            : true
        )
        .filter((t) => (coverageTrackFilter ? t.track === coverageTrackFilter : true))
        .map((t) => ({
          ...t,
          unit: reportingUnit(t.campus, t.section, settings.campuses, settings.new_hargeisa_units),
        }))
        .filter((t) => (campusFilter ? t.unit === campusFilter : true))
    : [];

  const teacherCoverage = scopedRosterForCoverage
    .map((t) => {
      const stats = obsByTeacher.get(normalizeTeacherLookupKey(t.name));
      return {
        name: t.name,
        campus: t.unit,
        section: t.section || "—",
        track: t.track,
        trackLabel: teachingTrackLabel(t.track),
        observationsCount: stats?.lessons ?? 0,
        avgPct: stats && stats.lessons > 0 ? Math.round((stats.sumPct / stats.lessons) * 10) / 10 : null,
        green: stats?.green ?? 0,
        amber: stats?.amber ?? 0,
        red: stats?.red ?? 0,
        lastDate: stats?.lastDate || null,
        observers: stats ? Array.from(stats.observers) : [],
      };
    })
    .sort(
      (a, b) =>
        a.section.localeCompare(b.section) ||
        a.observationsCount - b.observationsCount ||
        a.name.localeCompare(b.name)
    );

  const sectionAgg = new Map<
    string,
    {
      section: string;
      totalTeachers: number;
      observedTeachers: number;
      lessons: number;
      sumPct: number;
      scoredLessons: number;
      green: number;
      amber: number;
      red: number;
    }
  >();
  for (const row of teacherCoverage) {
    const secKey = row.section || "—";
    const cur = sectionAgg.get(secKey) || {
      section: secKey,
      totalTeachers: 0,
      observedTeachers: 0,
      lessons: 0,
      sumPct: 0,
      scoredLessons: 0,
      green: 0,
      amber: 0,
      red: 0,
    };
    cur.totalTeachers++;
    if (row.observationsCount > 0) {
      cur.observedTeachers++;
      cur.lessons += row.observationsCount;
      cur.green += row.green;
      cur.amber += row.amber;
      cur.red += row.red;
      if (row.avgPct !== null) {
        cur.sumPct += row.avgPct * row.observationsCount;
        cur.scoredLessons += row.observationsCount;
      }
    }
    sectionAgg.set(secKey, cur);
  }
  const sectionCoverageStats = Array.from(sectionAgg.values())
    .map((s) => ({
      section: s.section,
      totalTeachers: s.totalTeachers,
      observedTeachers: s.observedTeachers,
      unobservedTeachers: s.totalTeachers - s.observedTeachers,
      coveragePct: s.totalTeachers
        ? Math.round((s.observedTeachers / s.totalTeachers) * 100)
        : 0,
      lessons: s.lessons,
      avgPct: s.scoredLessons ? Math.round((s.sumPct / s.scoredLessons) * 10) / 10 : 0,
      green: s.green,
      amber: s.amber,
      red: s.red,
    }))
    .sort((a, b) => b.totalTeachers - a.totalTeachers);

  const trackAgg = new Map<
    string,
    {
      track: string;
      trackLabel: string;
      totalTeachers: number;
      observedTeachers: number;
      lessons: number;
      sumPct: number;
      green: number;
      amber: number;
      red: number;
    }
  >();
  for (const trk of TEACHING_TRACKS) {
    trackAgg.set(trk, {
      track: trk,
      trackLabel: teachingTrackLabel(trk),
      totalTeachers: 0,
      observedTeachers: 0,
      lessons: 0,
      sumPct: 0,
      green: 0,
      amber: 0,
      red: 0,
    });
  }
  for (const row of teacherCoverage) {
    const key = row.track || "Unassigned";
    const cur = trackAgg.get(key) || {
      track: key,
      trackLabel: teachingTrackLabel(row.track),
      totalTeachers: 0,
      observedTeachers: 0,
      lessons: 0,
      sumPct: 0,
      green: 0,
      amber: 0,
      red: 0,
    };
    cur.totalTeachers++;
    if (row.observationsCount > 0) cur.observedTeachers++;
    trackAgg.set(key, cur);
  }
  for (const o of filtered) {
    const tKey = normalizeTeacherLookupKey(o.teacherName || "");
    const resolvedTrack =
      trackByTeacherKey.get(tKey) ||
      inferTeachingTrackFromObservation({
        subject: o.subject,
        lessonTitle: o.lessonTitle,
        observerSection: observerSectionByName.get(o.canonicalObserver.trim().toLowerCase()),
        observerTitle: o.observerTitle,
      }) ||
      "English";
    const cur = trackAgg.get(resolvedTrack);
    if (!cur) continue;
    const pct = Number(o.percentage ?? 0);
    cur.lessons++;
    cur.sumPct += pct;
    if (pct >= settings.thresholds.greenScoreMin) cur.green++;
    else if (pct > 0 && pct < settings.thresholds.redScoreMax) cur.red++;
    else cur.amber++;
  }
  const trackCoverageStats = Array.from(trackAgg.values())
    .filter((t) => t.totalTeachers > 0 || t.lessons > 0)
    .map((t) => ({
      track: t.track,
      trackLabel: t.trackLabel,
      totalTeachers: t.totalTeachers,
      observedTeachers: t.observedTeachers,
      coveragePct: t.totalTeachers
        ? Math.round((t.observedTeachers / t.totalTeachers) * 100)
        : 0,
      lessons: t.lessons,
      avgPct: t.lessons ? Math.round((t.sumPct / t.lessons) * 10) / 10 : 0,
      green: t.green,
      amber: t.amber,
      red: t.red,
    }));

  const notObservedTeachers = teacherCoverage
    .filter((t) => t.observationsCount === 0)
    .map((t) => ({
      name: t.name,
      campus: t.campus,
      section: t.section,
      track: t.track,
      trackLabel: t.trackLabel,
    }))
    .sort((a, b) => a.campus.localeCompare(b.campus) || a.name.localeCompare(b.name));

  const semesterComparison =
    resolvedTerm.yearSemesters.length >= 2
      ? {
          yearLabel: resolvedTerm.yearSemesters[0].yearLabel,
          semesters: resolvedTerm.yearSemesters.map((sem) => {
            const rowsInSem = scopedAllObs.filter(
              (o) =>
                (!campusFilter || o.reportingUnit === campusFilter) &&
                (!observerFilter || o.canonicalObserver === observerFilter) &&
                Boolean(o.observedDate) &&
                (!sem.start || o.observedDate! >= sem.start) &&
                (!sem.end || o.observedDate! <= sem.end)
            );
            const sum = rowsInSem.reduce((s, r) => s + Number(r.percentage ?? 0), 0);
            const green = rowsInSem.filter((r) => Number(r.percentage ?? 0) >= settings.thresholds.greenScoreMin).length;
            const red = rowsInSem.filter(
              (r) => Number(r.percentage ?? 0) > 0 && Number(r.percentage ?? 0) < settings.thresholds.redScoreMax
            ).length;
            const teachersInSem = new Set(
              rowsInSem.map((r) => normalizeTeacherLookupKey(r.teacherName || "")).filter(Boolean)
            );
            return {
              id: sem.id,
              name: sem.name,
              start: sem.start,
              end: sem.end,
              lessons: rowsInSem.length,
              avgPct: rowsInSem.length ? Math.round((sum / rowsInSem.length) * 10) / 10 : null,
              green,
              red,
              teachersObserved: teachersInSem.size,
            };
          }),
        }
      : null;

  return NextResponse.json({
    canEdit: auth.perms.has("observers.edit") || auth.user.role === "HOD",
    canObserveForm: auth.user.role === "HOD" || auth.perms.has("lesson.observation"),
    canViewAll,
    canViewUnobserved,
    isCampusScoped,
    expectedTrackLabel: !isCampusScoped && expectedTrack ? teachingTrackLabel(expectedTrack) : null,
    scopeMode: effectiveScopeMode,
    scopeLabel,
    term: {
      selectedId: hasExplicitDates && requestedTerm === "custom" ? "custom" : resolvedTerm.selectedId,
      defaultTermId: termCatalog.defaultTermId,
      label: hasExplicitDates && requestedTerm === "custom" ? "Custom range" : resolvedTerm.label,
      from,
      to,
      options: termCatalog.options,
    },
    semesterComparison,
    totalLessons: filtered.length,
    bands,
    campusOptions,
    observerOptions,
    observerStats,
    campusStats,
    teacherStats,
    teacherCoverage,
    sectionCoverageStats,
    trackCoverageStats,
    suggestions,
    notObservedTeachers,
  });
}

export async function PATCH(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "observers.edit");
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = MergeObserversSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Select two observer spellings to merge." }, { status: 400 });
  }

  const { keepName, mergeAliasName } = parsed.data;
  if (keepName.toLowerCase() === mergeAliasName.toLowerCase()) {
    return NextResponse.json({ error: "Choose two distinct spellings." }, { status: 400 });
  }

  const db = getDb(env.DB);
  const nowIso = new Date().toISOString();
  await db
    .update(observations)
    .set({ observerName: keepName })
    .where(eq(observations.observerName, mergeAliasName));

  await recordAudit(env.DB, {
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "observer_merged",
    entityType: "observer",
    entityId: keepName,
    oldValue: { mergedAlias: mergeAliasName },
    newValue: { keptName: keepName },
  });

  return NextResponse.json({
    ok: true,
    message: `Merged observations written as "${mergeAliasName}" into "${keepName}" (${formatDateDMY(nowIso.slice(0, 10))}).`,
  });
}

export async function DELETE(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "observers.edit");
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = RemoveObserverSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Specify the observer name to remove." }, { status: 400 });
  }

  const { observerName, deleteObservations } = parsed.data;
  const targetLow = observerName.trim().toLowerCase();
  const db = getDb(env.DB);
  const nowIso = new Date().toISOString();

  const [obsDirectory, allObs] = await Promise.all([
    db.select().from(observers),
    db.select({ id: observations.id, observerName: observations.observerName }).from(observations),
  ]);

  const matchingDirRows = obsDirectory.filter((row) => {
    const canonLow = row.name.trim().toLowerCase();
    const aliases = parseAliases(row.alsoWrittenAs).map((a) => a.toLowerCase());
    return canonLow === targetLow || aliases.includes(targetLow);
  });

  const matchingNamesSet = new Set<string>([targetLow]);
  for (const row of matchingDirRows) {
    matchingNamesSet.add(row.name.trim().toLowerCase());
    for (const a of parseAliases(row.alsoWrittenAs)) matchingNamesSet.add(a.toLowerCase());
  }

  const matchingObsIds = allObs
    .filter((o) => matchingNamesSet.has(((o.observerName || "").trim() || "(Not recorded)").toLowerCase()))
    .map((o) => o.id);

  let deletedObsCount = 0;
  if (deleteObservations) {
    if (matchingObsIds.length > 0) {
      for (let i = 0; i < matchingObsIds.length; i += 80) {
        const chunk = matchingObsIds.slice(i, i + 80);
        await db.delete(observations).where(inArray(observations.id, chunk));
      }
      deletedObsCount = matchingObsIds.length;
    }
    if (matchingDirRows.length > 0) {
      await db
        .delete(observers)
        .where(inArray(observers.id, matchingDirRows.map((r) => r.id)));
    }
    await recomputePeriodRollups(env.DB);
  } else {
    if (matchingDirRows.length > 0) {
      await db
        .update(observers)
        .set({ status: "Removed", updatedAt: nowIso })
        .where(inArray(observers.id, matchingDirRows.map((r) => r.id)));
    } else {
      const remId = crypto.randomUUID();
      await db.insert(observers).values({
        id: remId,
        name: observerName.trim(),
        normalizedName: targetLow,
        status: "Removed",
        updatedAt: nowIso,
        rowHash: `app:obs:removed:${remId}:${nowIso}`,
        sourceSheet: "App",
        importedAt: nowIso,
      });
    }
  }

  await recordAudit(env.DB, {
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "observer_removed",
    entityType: "observer",
    entityId: observerName,
    oldValue: {
      observerName,
      matchedDirectoryRows: matchingDirRows.length,
      matchedObservations: matchingObsIds.length,
    },
    newValue: {
      deleteObservations,
      deletedObservationsCount: deletedObsCount,
      status: deleteObservations ? "Deleted" : "Removed",
    },
  });

  return NextResponse.json({
    ok: true,
    deletedObservationsCount: deletedObsCount,
    message: deleteObservations
      ? `Removed "${observerName}" and deleted ${deletedObsCount} observation record(s) from D1.`
      : `Marked "${observerName}" as Removed from the Observers directory (existing observation scores preserved).`,
  });
}
