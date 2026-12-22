import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import {
  actionItems,
  compiledReports,
  dailyReports,
  emAutofillPayloads,
  monthlyReports,
  observationDetails,
  observations,
  observers,
  users,
  workplanMonthActivities,
  workplans,
} from "@/db/schema";
import { getAllSettings } from "@/lib/settings/store";
import { isSchoolLeaderRole } from "@/lib/settings/defaults";
import { HISTORICAL_OBSERVER_SECTIONS, todayNairobiIso } from "@/lib/qa/rules";
import type { IqaSourceBundle, PlanRow } from "./builder";

export function previousMonthKey(ym: string): string {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  if (!y || !m) return ym;
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export function nextMonthKey(ym: string): string {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  if (!y || !m) return ym;
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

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

/** Loads all D1 tables required to construct the ELM Dashboard v1 IQA Monthly Report. */
export async function loadIqaReportSource(
  d1: D1Database,
  requestedMonth?: string
): Promise<IqaSourceBundle> {
  const today = todayNairobiIso();
  const month =
    requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth)
      ? requestedMonth
      : today.slice(0, 7);
  const prevMonth = previousMonthKey(month);
  const nextMonth = nextMonthKey(month);

  const db = getDb(d1);
  const [
    { values: settings },
    allUsers,
    obsDir,
    allObs,
    allDet,
    allDaily,
    allActions,
    allMonthly,
    allCompiled,
    allWorkplans,
    allWpActivities,
    savedPayloads,
  ] = await Promise.all([
    getAllSettings(d1),
    db.select().from(users),
    db.select().from(observers),
    db.select().from(observations).orderBy(desc(observations.observedDate)),
    db.select().from(observationDetails),
    db.select().from(dailyReports),
    db.select().from(actionItems),
    db.select().from(monthlyReports),
    db.select().from(compiledReports),
    db.select().from(workplans),
    db.select().from(workplanMonthActivities),
    db.select().from(emAutofillPayloads).orderBy(desc(emAutofillPayloads.updatedAt)),
  ]);

  const aliasMap: Record<string, string> = {};
  for (const row of obsDir) {
    const canon = row.name.trim();
    if (!canon) continue;
    aliasMap[canon.toLowerCase()] = canon;
    for (const alias of parseAliases(row.alsoWrittenAs)) {
      aliasMap[alias.toLowerCase()] = canon;
    }
  }

  const allowedNames = new Set<string>(Object.keys(HISTORICAL_OBSERVER_SECTIONS));
  const allowedEmails = new Set<string>();
  const excludedLeaderNames = new Set<string>();

  for (const u of allUsers) {
    const nameKey = u.name.trim().toLowerCase();
    const emailKey = u.email.trim().toLowerCase();
    if (u.role === "HOD" || u.role === "QUASO") {
      if (nameKey) allowedNames.add(nameKey);
      if (emailKey) allowedEmails.add(emailKey);
    } else if (isSchoolLeaderRole(u.role)) {
      if (nameKey) excludedLeaderNames.add(nameKey);
    }
  }
  for (const [scopeOwner, members] of Object.entries(settings.report_scope || {})) {
    const ownerLow = scopeOwner.trim().toLowerCase();
    if (ownerLow && !excludedLeaderNames.has(ownerLow)) allowedNames.add(ownerLow);
    for (const m of members || []) {
      const mLow = m.trim().toLowerCase();
      if (mLow && !excludedLeaderNames.has(mLow)) allowedNames.add(mLow);
    }
  }

  const activeHod = allUsers.find((u) => u.role === "HOD" && u.status === "Active");
  const anyHod = allUsers.find((u) => u.role === "HOD");
  const preparedBy = activeHod?.name || anyHod?.name || "Head of IQA";

  let savedPlan: PlanRow[] = [];
  const monthPayload = savedPayloads.find((p) => p.month === month);
  if (monthPayload) {
    try {
      const parsed = JSON.parse(monthPayload.payloadJson) as {
        plan?: Array<Partial<PlanRow>>;
        iqaPlan?: Array<Partial<PlanRow>>;
      };
      const rawPlan = Array.isArray(parsed.iqaPlan)
        ? parsed.iqaPlan
        : Array.isArray(parsed.plan)
          ? parsed.plan
          : [];
      savedPlan = rawPlan
        .map((r) => ({
          activity: String(r?.activity || "").trim(),
          where: String(r?.where || "").trim(),
          date: String(r?.date || "").trim(),
          owner: String(r?.owner || "").trim(),
        }))
        .filter((r) => r.activity);
    } catch {
      savedPlan = [];
    }
  }

  const filterPeriod = (targetYm: string) => ({
    month: targetYm,
    observations: allObs.filter((o) => o.observedDate?.startsWith(targetYm)),
    observationDetails: allDet.filter((d) => d.observedDate?.startsWith(targetYm)),
    dailyReports: allDaily.filter((d) => d.visitDate?.startsWith(targetYm)),
    workplans: allWorkplans.filter((w) => w.workDate?.startsWith(targetYm)),
    monthlyReports: allMonthly.filter((m) => m.month === targetYm),
    compiledReports: allCompiled.filter((c) => c.period === targetYm),
  });

  return {
    month,
    prevMonth,
    generatedAt: new Date().toISOString(),
    preparedBy,
    thresholds: {
      greenScoreMin: settings.thresholds.greenScoreMin,
      redScoreMax: settings.thresholds.redScoreMax,
      actionOverdueDays: settings.thresholds.actionOverdueDays,
    },
    departmentObservers: {
      allowedNames: Array.from(allowedNames),
      allowedEmails: Array.from(allowedEmails),
      excludedLeaderNames: Array.from(excludedLeaderNames),
      aliasMap,
    },
    current: filterPeriod(month),
    previous: filterPeriod(prevMonth),
    actionItems: allActions,
    nextMonthWorkplans: allWorkplans.filter((w) => w.workDate?.startsWith(nextMonth)),
    nextMonthActivities: allWpActivities.filter((a) => a.month === nextMonth),
    savedPlan,
  };
}
