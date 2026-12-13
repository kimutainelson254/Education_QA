import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { dailyReports, observations, periodRollups } from "@/db/schema";
import { getAllSettings } from "@/lib/settings/store";
import { reportingUnit, weekStartFor } from "./rules";

export interface RollupSummary {
  periodType: "week" | "month";
  periodKey: string;
  lessons: number;
  avgScorePct: number | null;
  green: number;
  amber: number;
  red: number;
  dailyVisits: number;
  nonObsVisits: number;
}

/**
 * Computes and persists week and month rollup rows into `period_rollups`
 * whenever observations or reports change, preventing expensive full-table scans on view.
 */
export async function recomputePeriodRollups(d1: D1Database): Promise<{
  weeksUpdated: number;
  monthsUpdated: number;
  computedAt: string;
}> {
  const db = getDb(d1);
  const [{ values: settings }, allObs, allDaily] = await Promise.all([
    getAllSettings(d1),
    db.select().from(observations),
    db.select().from(dailyReports),
  ]);

  const greenMin = settings.thresholds.greenScoreMin;
  const redMax = settings.thresholds.redScoreMax;
  const nowIso = new Date().toISOString();

  type Acc = {
    lessons: number;
    pctSum: number;
    green: number;
    amber: number;
    red: number;
    dailyVisits: number;
    nonObsVisits: number;
  };

  const makeAcc = (): Acc => ({
    lessons: 0,
    pctSum: 0,
    green: 0,
    amber: 0,
    red: 0,
    dailyVisits: 0,
    nonObsVisits: 0,
  });

  const weekMap = new Map<string, Acc>();
  const monthMap = new Map<string, Acc>();

  for (const o of allObs) {
    if (!o.observedDate || o.observedDate.length < 10) continue;
    // Touch reportingUnit cleanly to keep parity with campus unit rollups
    reportingUnit(o.campus, o.section, settings.campuses, settings.new_hargeisa_units);
    const pct = Number(o.percentage ?? 0);
    const wk = weekStartFor(o.observedDate);
    const mo = o.observedDate.slice(0, 7);

    for (const [m, k] of [
      [weekMap, wk],
      [monthMap, mo],
    ] as const) {
      const a = m.get(k) || makeAcc();
      a.lessons++;
      a.pctSum += pct;
      if (pct >= greenMin) a.green++;
      else if (pct > 0 && pct < redMax) a.red++;
      else a.amber++;
      m.set(k, a);
    }
  }

  for (const d of allDaily) {
    if (!d.visitDate || d.visitDate.length < 10) continue;
    const wk = weekStartFor(d.visitDate);
    const mo = d.visitDate.slice(0, 7);
    for (const [m, k] of [
      [weekMap, wk],
      [monthMap, mo],
    ] as const) {
      const a = m.get(k) || makeAcc();
      if (d.isNonObservation) a.nonObsVisits++;
      else a.dailyVisits++;
      m.set(k, a);
    }
  }

  const upsertBatch: Array<{
    key: string;
    periodType: string;
    periodKey: string;
    summaryJson: string;
    computedAt: string;
  }> = [];

  for (const [wk, a] of weekMap.entries()) {
    const summary: RollupSummary = {
      periodType: "week",
      periodKey: wk,
      lessons: a.lessons,
      avgScorePct: a.lessons ? Math.round((a.pctSum / a.lessons) * 10) / 10 : null,
      green: a.green,
      amber: a.amber,
      red: a.red,
      dailyVisits: a.dailyVisits,
      nonObsVisits: a.nonObsVisits,
    };
    upsertBatch.push({
      key: `week:${wk}`,
      periodType: "week",
      periodKey: wk,
      summaryJson: JSON.stringify(summary),
      computedAt: nowIso,
    });
  }

  for (const [mo, a] of monthMap.entries()) {
    const summary: RollupSummary = {
      periodType: "month",
      periodKey: mo,
      lessons: a.lessons,
      avgScorePct: a.lessons ? Math.round((a.pctSum / a.lessons) * 10) / 10 : null,
      green: a.green,
      amber: a.amber,
      red: a.red,
      dailyVisits: a.dailyVisits,
      nonObsVisits: a.nonObsVisits,
    };
    upsertBatch.push({
      key: `month:${mo}`,
      periodType: "month",
      periodKey: mo,
      summaryJson: JSON.stringify(summary),
      computedAt: nowIso,
    });
  }

  // Upsert in 40-statement chunks to respect D1 batch limits
  for (let i = 0; i < upsertBatch.length; i += 40) {
    const slice = upsertBatch.slice(i, i + 40);
    await Promise.all(
      slice.map((row) =>
        db
          .insert(periodRollups)
          .values(row)
          .onConflictDoUpdate({
            target: periodRollups.key,
            set: {
              summaryJson: row.summaryJson,
              computedAt: row.computedAt,
            },
          })
      )
    );
  }

  return {
    weeksUpdated: weekMap.size,
    monthsUpdated: monthMap.size,
    computedAt: nowIso,
  };
}

export async function getRecentRollups(d1: D1Database): Promise<RollupSummary[]> {
  const db = getDb(d1);
  const rows = await db
    .select()
    .from(periodRollups)
    .orderBy(desc(periodRollups.periodKey))
    .limit(24);
  return rows
    .map((r) => {
      try {
        return JSON.parse(r.summaryJson) as RollupSummary;
      } catch {
        return null;
      }
    })
    .filter((x): x is RollupSummary => x !== null);
}
