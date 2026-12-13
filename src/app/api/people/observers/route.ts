import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { observations, observers, teachers, users } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { getAllSettings } from "@/lib/settings/store";
import {
  damerauEditDistance,
  eachDayIso,
  isSchoolDay,
  reportingUnit,
  todayNairobiIso,
} from "@/lib/qa/rules";

const MergeObserversSchema = z.object({
  action: z.literal("merge"),
  keepName: z.string().trim().min(2),
  mergeAliasName: z.string().trim().min(2),
});

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "observers");
  if ("response" in auth) return auth.response;

  const sp = request.nextUrl.searchParams;
  const campusFilter = (sp.get("campus") || "").trim();
  const observerFilter = (sp.get("observer") || "").trim();
  const from = sp.get("from") || "";
  const to = sp.get("to") || todayNairobiIso();

  const db = getDb(env.DB);
  const [{ values: settings }, allObs, obsDirectory, rosterTeachers, activeUsers] = await Promise.all([
    getAllSettings(env.DB),
    db.select().from(observations),
    db.select().from(observers),
    db.select().from(teachers).where(eq(teachers.status, "Active")),
    db.select().from(users),
  ]);

  // Build alias -> canonical observer name map
  const aliasMap = new Map<string, string>();
  for (const row of obsDirectory) {
    const canon = row.name.trim();
    aliasMap.set(canon.toLowerCase(), canon);
    if (row.alsoWrittenAs) {
      const raw = row.alsoWrittenAs.trim();
      let list: string[] = [];
      if (raw.startsWith("[")) {
        try {
          list = JSON.parse(raw) as string[];
        } catch {
          list = [];
        }
      } else {
        list = raw.split(/[;,|]+/);
      }
      for (const a of list) {
        const clean = String(a).trim().toLowerCase();
        if (clean) aliasMap.set(clean, canon);
      }
    }
  }

  const mappedObs = allObs
    .filter((o) => (!from || (o.observedDate && o.observedDate >= from)) && (!to || (o.observedDate && o.observedDate <= to)))
    .map((o) => {
      const rawObs = (o.observerName || "").trim() || "(Not recorded)";
      const canonicalObserver = aliasMap.get(rawObs.toLowerCase()) || rawObs;
      const unit = reportingUnit(o.campus, o.section, settings.campuses, settings.new_hargeisa_units);
      return {
        ...o,
        canonicalObserver,
        reportingUnit: unit,
      };
    });

  const campusOptions = Array.from(new Set(mappedObs.map((o) => o.reportingUnit))).sort();
  const observerOptions = Array.from(new Set(mappedObs.map((o) => o.canonicalObserver))).sort();

  const filtered = mappedObs.filter(
    (o) =>
      (!campusFilter || o.reportingUnit === campusFilter) &&
      (!observerFilter || o.canonicalObserver === observerFilter)
  );

  // Per-observer statistics + bands
  const targetByName = new Map(
    activeUsers.map((u) => [u.name.trim().toLowerCase(), u.dailyTarget || settings.thresholds.defaultDailyTarget])
  );
  const schoolDays = from ? Math.max(1, eachDayIso(from, to).filter((d) => isSchoolDay(d)).length) : 20;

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

  for (const o of filtered) {
    const pct = Number(o.percentage ?? 0);
    const isGreen = pct >= settings.thresholds.greenScoreMin;
    const isRed = pct > 0 && pct < settings.thresholds.redScoreMax;
    if (isGreen) bands.green++;
    else if (isRed) bands.red++;
    else bands.amber++;

    const ob = byObs.get(o.canonicalObserver) || {
      name: o.canonicalObserver,
      title: o.observerTitle || "",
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

  // Suggest close spelling duplicates via damerauEditDistance
  const suggestions: Array<{ primary: string; candidate: string }> = [];
  for (let i = 0; i < observerOptions.length; i++) {
    for (let j = i + 1; j < observerOptions.length; j++) {
      const a = observerOptions[i].toLowerCase();
      const b = observerOptions[j].toLowerCase();
      if (damerauEditDistance(a, b) <= 2) {
        suggestions.push({ primary: observerOptions[i], candidate: observerOptions[j] });
      }
    }
  }

  const observedTeacherKeys = new Set(
    filtered.map((o) => (o.teacherName || "").trim().toLowerCase()).filter(Boolean)
  );
  const notObservedTeachers = rosterTeachers
    .filter((t) => !observedTeacherKeys.has(t.name.trim().toLowerCase()))
    .filter((t) =>
      campusFilter
        ? reportingUnit(t.campus, t.section, settings.campuses, settings.new_hargeisa_units) === campusFilter
        : true
    )
    .slice(0, 40)
    .map((t) => ({ name: t.name, campus: t.campus, section: t.section }));

  return NextResponse.json({
    canEdit: auth.perms.has("observers.edit") || auth.user.role === "HOD",
    totalLessons: filtered.length,
    bands,
    campusOptions,
    observerOptions,
    observerStats,
    campusStats,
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
    message: `Merged observations written as "${mergeAliasName}" into "${keepName}" (${nowIso.slice(0, 10)}).`,
  });
}
