import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  actionItems,
  analystReports,
  compiledReports,
  monthlyReports,
  observations,
  weeklyReports,
} from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { getAllSettings } from "@/lib/settings/store";
import {
  addDaysIso,
  clusterIssues,
  lastWednesday,
  todayNairobiIso,
  weekStartFor,
} from "@/lib/qa/rules";

const SaveCompiledSchema = z.object({
  action: z.enum(["create", "set_status"]),
  id: z.string().optional(),
  reportType: z.enum(["Weekly", "Monthly"]).optional().default("Weekly"),
  period: z.string().trim().min(4).optional(),
  scope: z.string().trim().optional().default("All QUASO"),
  execSummary: z.string().trim().optional().default(""),
  strategicReco: z.string().trim().optional().default(""),
  status: z.enum(["Draft", "Reviewed", "Sent"]).optional(),
});

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "compile");
  if ("response" in auth) return auth.response;

  const sp = request.nextUrl.searchParams;
  const reportType = sp.get("type") === "Monthly" ? "Monthly" : "Weekly";
  const compilationMode =
    sp.get("mode") === "standard" || sp.get("mode") === "non_obs" ? sp.get("mode")! : "auto";
  const today = todayNairobiIso();
  const defaultPeriod =
    reportType === "Monthly"
      ? today.slice(0, 7)
      : weekStartFor(lastWednesday(today));
  const period = (sp.get("period") || defaultPeriod).trim();

  const db = getDb(env.DB);
  const [{ values: settings }, compiledList, allWeekly, allMonthly, allObs, allActions, allAnalyst] =
    await Promise.all([
      getAllSettings(env.DB),
      db.select().from(compiledReports).orderBy(desc(compiledReports.createdAt)),
      db.select().from(weeklyReports),
      db.select().from(monthlyReports),
      db.select().from(observations),
      db.select().from(actionItems),
      db.select().from(analystReports).orderBy(desc(analystReports.uploadedAt)),
    ]);

  const coveredSet = new Set(
    Object.keys(settings.covered_by || {}).map((k) => k.trim().toLowerCase())
  );

  const weekEnd = reportType === "Weekly" && /^\d{4}-\d{2}-\d{2}$/.test(period)
    ? addDaysIso(period, 4)
    : "";

  const obsInPeriod = allObs.filter((o) =>
    reportType === "Monthly"
      ? Boolean(o.observedDate?.startsWith(period))
      : Boolean(o.observedDate && o.observedDate >= period && o.observedDate <= weekEnd)
  );

  const submittedUnits =
    reportType === "Monthly"
      ? allMonthly.filter(
          (m) => m.month === period && !coveredSet.has((m.officerName || "").trim().toLowerCase())
        )
      : allWeekly.filter(
          (w) =>
            w.weekStart === period &&
            !coveredSet.has((w.officerName || "").trim().toLowerCase())
        );

  const avgScorePct = obsInPeriod.length
    ? Math.round(
        (obsInPeriod.reduce((s, o) => s + Number(o.percentage ?? 0), 0) / obsInPeriod.length) * 10
      ) / 10
    : null;

  const issueLines: Array<{ text: string; period: string }> = [];
  if (reportType === "Weekly") {
    for (const w of submittedUnits as typeof allWeekly) {
      [w.safetyIssue, w.academicIssue, w.curriculumIssue, w.staffingIssue, w.systemicWeaknesses]
        .filter(Boolean)
        .forEach((raw) => {
          String(raw)
            .split(/\r?\n/)
            .forEach((line) => issueLines.push({ text: line, period: w.officerName || period }));
        });
    }
  } else {
    for (const m of submittedUnits as typeof allMonthly) {
      [m.keyIssues]
        .filter(Boolean)
        .forEach((raw) => {
          String(raw)
            .split(/\r?\n/)
            .forEach((line) => issueLines.push({ text: line, period: m.officerName || period }));
        });
    }
  }

  const recurringThemes = clusterIssues(issueLines).slice(0, 8);
  const matchedAnalyst = allAnalyst.find((a) =>
    reportType === "Monthly"
      ? a.reportType === "Monthly" && a.month === period
      : a.reportType === "Weekly" && (a.periodStart === period || a.periodEnd === weekEnd)
  );

  const nonObsCount =
    reportType === "Weekly"
      ? (submittedUnits as typeof allWeekly).filter((w) => w.reportMode === "non_obs").length
      : 0;
  const detectedNonObs =
    compilationMode === "non_obs" ||
    (compilationMode === "auto" &&
      obsInPeriod.length === 0 &&
      submittedUnits.length > 0 &&
      nonObsCount === submittedUnits.length);

  const openActionsCount = allActions.filter((a) => (a.status || "Open") !== "Closed").length;
  const periodLabel = reportType === "Weekly" && weekEnd ? `${period} to ${weekEnd}` : period;

  const autoExecSummary =
    reportType === "Weekly"
      ? detectedNonObs
        ? `Weekly Department Executive Summary (${periodLabel}): ${submittedUnits.length} officer report(s) compiled in non-observation mode across covered campuses. ${openActionsCount} department action item(s) remain open.${recurringThemes.length ? ` Key recurring focus: ${recurringThemes.slice(0, 3).map((t) => t.text).join("; ")}.` : ""}`
        : `Weekly Department Compilation (${periodLabel}): ${submittedUnits.length} officer report(s) consolidated, covering ${obsInPeriod.length} lesson observation(s)${avgScorePct !== null ? ` at a department average of ${avgScorePct}%` : ""}. ${openActionsCount} action item(s) remain open.${recurringThemes.length ? ` Primary recurring themes: ${recurringThemes.slice(0, 3).map((t) => t.text).join("; ")}.` : ""}`
      : `Monthly Department Compilation (${period}): ${submittedUnits.length} monthly officer report(s) consolidated across ${obsInPeriod.length} lesson observation(s)${avgScorePct !== null ? ` with an overall department average of ${avgScorePct}%` : ""}. ${openActionsCount} action item(s) currently open.`;

  const recoList =
    reportType === "Weekly"
      ? (submittedUnits as typeof allWeekly).map((w) => w.recommendations).filter(Boolean)
      : (submittedUnits as typeof allMonthly).map((m) => m.prioritiesNextMonth).filter(Boolean);
  const autoStrategicReco = Array.from(
    new Set(recoList.map((r) => String(r || "").trim()).filter(Boolean))
  )
    .slice(0, 6)
    .map((r) => `- ${r}`)
    .join("\n");

  return NextResponse.json({
    reportType,
    period,
    weekEnd,
    compilationMode,
    detectedNonObs,
    preview: {
      lessonsObserved: obsInPeriod.length,
      avgScorePct,
      submissionsCount: submittedUnits.length,
      openActionsCount,
      recurringThemes,
      autoExecSummary,
      autoStrategicReco,
      analystReport: matchedAnalyst
        ? {
            id: matchedAnalyst.id,
            fileName: matchedAnalyst.fileName,
            pdfUrl: matchedAnalyst.pdfUrl,
            uploadedBy: matchedAnalyst.uploadedBy,
            note: matchedAnalyst.note,
          }
        : null,
      submissions: submittedUnits.map((s) => ({
        officer: s.officerName,
        section: s.section,
        lessons: s.lessonsObserved,
        avg: "avgScore" in s ? s.avgScore : null,
        pdfUrl: s.pdfUrl,
        status: s.status,
      })),
    },
    compiled: compiledList.slice(0, 30),
  });
}

export async function POST(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "compile");
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = SaveCompiledSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid compiler update." }, { status: 400 });
  }

  const d = parsed.data;
  const db = getDb(env.DB);
  const nowIso = new Date().toISOString();

  if (d.action === "set_status") {
    if (!d.id || !d.status) {
      return NextResponse.json({ error: "Missing compiled report ID or status." }, { status: 400 });
    }
    const existing = await db
      .select()
      .from(compiledReports)
      .where(eq(compiledReports.id, d.id))
      .limit(1);
    if (!existing[0]) {
      return NextResponse.json({ error: "Compiled version not found." }, { status: 404 });
    }
    await db
      .update(compiledReports)
      .set({
        status: d.status,
        ...(d.status === "Reviewed"
          ? { reviewedBy: auth.user.name, reviewedOn: nowIso.slice(0, 10) }
          : {}),
        ...(d.status === "Sent"
          ? { sentBy: auth.user.name, sentOn: nowIso.slice(0, 10) }
          : {}),
        updatedAt: nowIso,
      })
      .where(eq(compiledReports.id, d.id));

    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "compiled_status_changed",
      entityType: "compiled_report",
      entityId: d.id,
      oldValue: { status: existing[0].status },
      newValue: { status: d.status },
    });

    return NextResponse.json({ ok: true, message: `Marked compiled report as ${d.status}.` });
  }

  const existingVersions = await db
    .select({ version: compiledReports.version })
    .from(compiledReports)
    .where(eq(compiledReports.period, d.period || ""));
  const nextVersion =
    existingVersions.reduce((mx, r) => Math.max(mx, r.version || 0), 0) + 1;

  const id = `CMP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  await db.insert(compiledReports).values({
    id,
    createdAt: nowIso,
    reportType: d.reportType,
    period: d.period || todayNairobiIso().slice(0, 7),
    scope: d.scope,
    generatedBy: auth.user.name,
    version: nextVersion,
    status: "Draft",
    execSummary: d.execSummary || null,
    strategicReco: d.strategicReco || null,
    updatedAt: nowIso,
    rowHash: `app:cmp:${id}:${nowIso}`,
    sourceSheet: "App",
    importedAt: nowIso,
  });

  await recordAudit(env.DB, {
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "compiled_version_created",
    entityType: "compiled_report",
    entityId: id,
    newValue: { reportType: d.reportType, period: d.period, version: nextVersion },
  });

  return NextResponse.json({
    ok: true,
    id,
    version: nextVersion,
    message: `Saved compiled draft v${nextVersion}.`,
  });
}
