import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte, like, lt, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { observationDetails, observations } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { getAllSettings } from "@/lib/settings/store";
import { reportingUnit } from "@/lib/qa/rules";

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

  // Rubric indicator breakdown drawer lookup
  if (detailId) {
    const headerRows = await db
      .select()
      .from(observations)
      .where(eq(observations.id, detailId))
      .limit(1);
    const header = headerRows[0];
    if (!header) {
      return NextResponse.json({ error: "Observation not found." }, { status: 404 });
    }
    if (
      !canAll &&
      (header.observerName || "").trim().toLowerCase() !== auth.user.name.trim().toLowerCase()
    ) {
      return NextResponse.json(
        { error: "You can only view rubric breakdowns for your own observations." },
        { status: 403 }
      );
    }
    const details = await db
      .select()
      .from(observationDetails)
      .where(eq(observationDetails.observationId, detailId));

    return NextResponse.json({ observation: header, details });
  }

  const q = (sp.get("q") || "").trim();
  const campusFilter = (sp.get("campus") || "").trim();
  const band = (sp.get("band") || "").trim();
  const page = Math.max(1, Number(sp.get("page") || 1));
  const pageSize = 25;

  const [{ values: settings }, allCountCheck] = await Promise.all([
    getAllSettings(env.DB),
    Promise.resolve(null),
  ]);
  void allCountCheck;

  const conditions = [];
  if (!canAll) {
    conditions.push(sql`lower(trim(${observations.observerName})) = ${auth.user.name.trim().toLowerCase()}`);
  }
  if (q) {
    const pat = `%${q}%`;
    conditions.push(
      or(
        like(observations.teacherName, pat),
        like(observations.observerName, pat),
        like(observations.subject, pat),
        like(observations.lessonTitle, pat),
        like(observations.campus, pat)
      )
    );
  }
  if (band === "green") {
    conditions.push(gte(observations.percentage, settings.thresholds.greenScoreMin));
  } else if (band === "red") {
    conditions.push(
      and(
        sql`${observations.percentage} > 0`,
        lt(observations.percentage, settings.thresholds.redScoreMax)
      )
    );
  } else if (band === "amber") {
    conditions.push(
      and(
        gte(observations.percentage, settings.thresholds.redScoreMax),
        lt(observations.percentage, settings.thresholds.greenScoreMin)
      )
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const rawRows = await db
    .select()
    .from(observations)
    .where(whereClause)
    .orderBy(desc(observations.observedDate), desc(observations.submittedAt));

  const unitMapped = rawRows.map((r) => ({
    ...r,
    reportingUnit: reportingUnit(
      r.campus,
      r.section,
      settings.campuses,
      settings.new_hargeisa_units
    ),
  }));

  const campusFiltered = campusFilter
    ? unitMapped.filter((r) => r.reportingUnit === campusFilter)
    : unitMapped;

  const total = campusFiltered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;

  const campusOptions = Array.from(new Set(unitMapped.map((r) => r.reportingUnit))).sort();

  return NextResponse.json({
    total,
    page: safePage,
    pageSize,
    totalPages,
    campusOptions,
    rows: campusFiltered.slice(start, start + pageSize),
  });
}
