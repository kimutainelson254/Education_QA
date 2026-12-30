import { and, desc, gte, like, lt, lte, or, sql } from "drizzle-orm";
import type { getDb } from "@/db";
import { observations } from "@/db/schema";
import type { SessionUser } from "@/lib/auth/session";
import type { AppSettingsSnapshot } from "@/lib/settings/store";
import { isSchoolLeaderRole } from "@/lib/settings/defaults";
import { campusMatchesScope, reportingUnit } from "./rules";

export interface ObservationQueryFilters {
  q?: string;
  campus?: string;
  band?: string;
  from?: string;
  to?: string;
  observer?: string;
  limit?: number;
}

function isIsoDate(v: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(v);
}

/**
 * Shared role-scoped observation query used by both GET /api/observations and CSV exports
 * so Campus Leaders, QUASOs, Section Heads, and HOD/EM see consistent filtered datasets.
 */
export async function queryScopedObservations(
  db: ReturnType<typeof getDb>,
  settings: AppSettingsSnapshot,
  user: SessionUser,
  perms: Set<string>,
  filters: ObservationQueryFilters
) {
  const canAll =
    perms.has("all.observations") ||
    user.role === "HOD" ||
    user.role === "Education Manager";
  const isCampusLeader = isSchoolLeaderRole(user.role);
  const campusScope = isCampusLeader ? (user.campusScope || "").trim() : "";

  const q = (filters.q || "").trim();
  const campusFilter = (filters.campus || "").trim();
  const band = (filters.band || "").trim();
  const from = (filters.from || "").trim();
  const to = (filters.to || "").trim();
  const observerFilter = (filters.observer || "").trim().toLowerCase();

  const conditions = [];
  if (!canAll && !isCampusLeader) {
    conditions.push(
      sql`lower(trim(${observations.observerName})) = ${user.name.trim().toLowerCase()}`
    );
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
  if (isIsoDate(from)) {
    conditions.push(gte(observations.observedDate, from));
  }
  if (isIsoDate(to)) {
    conditions.push(lte(observations.observedDate, to));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const baseQuery = db
    .select({
      id: observations.id,
      observedDate: observations.observedDate,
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
      percentage: observations.percentage,
      rubricPdfUrl: observations.rubricPdfUrl,
    })
    .from(observations)
    .where(whereClause)
    .orderBy(desc(observations.observedDate), desc(observations.submittedAt));

  const rawRows = filters.limit
    ? await baseQuery.limit(filters.limit)
    : await baseQuery;

  const unitMapped = rawRows
    .map((r) => ({
      ...r,
      reportingUnit: reportingUnit(
        r.campus,
        r.section,
        settings.campuses,
        settings.new_hargeisa_units
      ),
    }))
    .filter((r) => {
      if (canAll || !isCampusLeader) return true;
      if (campusScope) {
        return campusMatchesScope(
          r.campus,
          r.section,
          campusScope,
          settings.campuses,
          settings.new_hargeisa_units
        );
      }
      return (
        (r.observerName || "").trim().toLowerCase() ===
        user.name.trim().toLowerCase()
      );
    });

  const campusOptions = Array.from(
    new Set(unitMapped.map((r) => r.reportingUnit).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const observerOptions = Array.from(
    new Set(
      unitMapped
        .map((r) => (r.observerName || "").replace(/\s+/g, " ").trim())
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));

  const filteredRows = unitMapped.filter((r) => {
    if (campusFilter && r.reportingUnit !== campusFilter) return false;
    if (
      observerFilter &&
      (r.observerName || "").replace(/\s+/g, " ").trim().toLowerCase() !==
        observerFilter
    ) {
      return false;
    }
    return true;
  });

  return {
    rows: filteredRows,
    campusOptions,
    observerOptions,
    canAll,
    isCampusLeader,
  };
}
