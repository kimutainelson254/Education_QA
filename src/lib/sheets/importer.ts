import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import type { QuasoEnv } from "@/lib/env";
import { recomputePeriodRollups } from "@/lib/qa/rollups";
import { batchFetchSheetRanges, fetchSpreadsheetTabs, getReadOnlySheetsToken } from "./client";
import {
  isLikelyDataRowNotHeader,
  isNonObsDailyRow,
  normalizeIsoDate,
  normalizeMonthKey,
  normalizePersonKey,
  nullableText,
  parseFloatOrNull,
  parseIntOrNull,
  sha256Hex,
  trimCell,
} from "./normalize";

export interface TabImportStats {
  tabName: string;
  tableName: string;
  totalSheetRows: number;
  newCount: number;
  changedCount: number;
  unchangedCount: number;
  rejectedCount: number;
  rejectedReasons: Array<{ sourceRow: number; reason: string }>;
}

export interface ComparisonSummary {
  tabsCompared: Array<{ tabName: string; sheetRows: number; d1Rows: number }>;
  observationsByMonth: Array<{ month: string; sheetCount: number; d1Count: number }>;
  avgScoreByCampus: Array<{ campus: string; sheetAvg: number | null; d1Avg: number | null }>;
  unmappedTabs: Array<{ title: string; sheetId: number }>;
}

export interface ImportRunResult {
  runId: string;
  mode: "dry_run" | "live" | "cron";
  startedAt: string;
  finishedAt: string;
  tabStats: TabImportStats[];
  comparison: ComparisonSummary;
}

const KNOWN_TABS = [
  "Observations",
  "Details",
  "Observer Tracking",
  "Daily",
  "Weekly",
  "Monthly",
  "ActionPlans",
  "Compiled",
  "Teachers",
  "Observers",
  "Workplans",
  "AnalystReports",
  "EM_Autofill",
  "AILog",
  "Verification_Registry",
  "Verification_Log",
] as const;

const TAB_TO_SQL_TABLE: Record<(typeof KNOWN_TABS)[number], string> = {
  Observations: "observations",
  Details: "observation_details",
  "Observer Tracking": "observer_tracking_legacy",
  Daily: "daily_reports",
  Weekly: "weekly_reports",
  Monthly: "monthly_reports",
  ActionPlans: "action_items",
  Compiled: "compiled_reports",
  Teachers: "teachers",
  Observers: "observers",
  Workplans: "workplans",
  AnalystReports: "analyst_reports",
  EM_Autofill: "em_autofill_payloads",
  AILog: "ai_logs",
  Verification_Registry: "verification_registry",
  Verification_Log: "verification_logs",
};

async function existingHashMap(
  d1: D1Database,
  tableName: string,
  pkCol = "id"
): Promise<Map<string, { hash: string; sourceSheet: string | null }>> {
  const res = await d1
    .prepare(`SELECT ${pkCol} AS k, row_hash AS h, source_sheet AS s FROM ${tableName}`)
    .all<{ k: string; h: string; s: string | null }>();
  const map = new Map<string, { hash: string; sourceSheet: string | null }>();
  for (const r of res.results || []) {
    map.set(r.k, { hash: r.h, sourceSheet: r.s ?? null });
  }
  return map;
}

async function pruneStaleSheetRows(
  d1: D1Database,
  tableName: string,
  pkCol: string,
  tabName: string,
  existing: Map<string, { hash: string; sourceSheet: string | null }>,
  seenIdsInTab: Set<string>
): Promise<number> {
  if (seenIdsInTab.size === 0) return 0;
  const sheetOriginIds: string[] = [];
  for (const [id, meta] of existing.entries()) {
    if (meta.sourceSheet === tabName) {
      sheetOriginIds.push(id);
    }
  }
  if (sheetOriginIds.length === 0) return 0;
  // Sanity guard against partial/glitched Sheets reads wiping half a table
  if (seenIdsInTab.size < Math.floor(sheetOriginIds.length * 0.5)) return 0;

  const staleIds = sheetOriginIds.filter((id) => !seenIdsInTab.has(id));
  if (staleIds.length === 0) return 0;

  const CHUNK = 80;
  for (let i = 0; i < staleIds.length; i += CHUNK) {
    const slice = staleIds.slice(i, i + CHUNK);
    const placeholders = slice.map(() => "?").join(",");
    await d1
      .prepare(`DELETE FROM ${tableName} WHERE ${pkCol} IN (${placeholders}) AND source_sheet = ?`)
      .bind(...slice, tabName)
      .run();
  }
  return staleIds.length;
}

async function execBatched(d1: D1Database, stmts: D1PreparedStatement[]): Promise<void> {
  const CHUNK = 50;
  for (let i = 0; i < stmts.length; i += CHUNK) {
    await d1.batch(stmts.slice(i, i + CHUNK));
  }
}

function isBlankRow(cells: string[]): boolean {
  return cells.every((c) => trimCell(c) === "");
}

export async function runSheetImport(
  env: QuasoEnv,
  opts: { dryRun: boolean; triggeredBy: string; mode?: "dry_run" | "live" | "cron" }
): Promise<ImportRunResult> {
  if (!env.GOOGLE_SA_KEY) {
    throw new Error("GOOGLE_SA_KEY secret is not configured.");
  }
  const spreadsheetId = env.REPORTS_SHEET_ID || "1yNbsvWFz1sRW7UW3TSkrqZ3PXEC_LKQoTFLY_Qg6uAk";
  const startedAt = new Date().toISOString();
  const mode = opts.mode || (opts.dryRun ? "dry_run" : "live");
  const dryRun = opts.dryRun;

  const token = await getReadOnlySheetsToken(env.GOOGLE_SA_KEY);
  const meta = await fetchSpreadsheetTabs(token, spreadsheetId);
  const existingTitles = new Set(meta.tabs.map((t) => t.title));

  const targetTabs = KNOWN_TABS.filter((t) => existingTitles.has(t));
  const unmappedTabs = meta.tabs
    .filter((t) => !(KNOWN_TABS as readonly string[]).includes(t.title))
    .map((t) => ({ title: t.title, sheetId: t.sheetId }));

  const ranges = targetTabs.map((t) => `'${t.replace(/'/g, "''")}'!A1:AZ`);
  const fetched = targetTabs.length ? await batchFetchSheetRanges(token, spreadsheetId, ranges) : [];
  const tabData = new Map<string, string[][]>();
  targetTabs.forEach((t, i) => tabData.set(t, fetched[i]?.values || []));

  const importedAt = new Date().toISOString();
  const tabStats: TabImportStats[] = [];
  const sheetCounts = new Map<string, number>();

  // Aggregate Sheet observation metrics for comparison report (zero PII)
  const sheetObsByMonth = new Map<string, number>();
  const sheetObsByCampus = new Map<string, { sum: number; count: number }>();

  for (const tabName of targetTabs) {
    const tableName = TAB_TO_SQL_TABLE[tabName];
    const pkCol = tabName === "Verification_Registry" ? "verification_no" : "id";
    const rows = tabData.get(tabName) || [];
    const hasHeader = rows.length > 0 && !isLikelyDataRowNotHeader(rows[0] || []);
    const bodyRows = hasHeader ? rows.slice(1) : rows;

    const existing = await existingHashMap(env.DB, tableName, pkCol);
    const seenIdsInTab = new Set<string>();
    const stmts: D1PreparedStatement[] = [];

    const stats: TabImportStats = {
      tabName,
      tableName,
      totalSheetRows: 0,
      newCount: 0,
      changedCount: 0,
      unchangedCount: 0,
      rejectedCount: 0,
      rejectedReasons: [],
    };

    for (let idx = 0; idx < bodyRows.length; idx++) {
      const cells = bodyRows[idx] || [];
      const sourceRow = idx + (hasHeader ? 2 : 1); // 1-based Sheet row number
      if (isBlankRow(cells)) continue;
      stats.totalSheetRows++;

      const rowHash = await sha256Hex(JSON.stringify(cells));
      let recordId = "";
      let rejectionReason = "";
      let stmt: D1PreparedStatement | null = null;

      if (tabName === "Observations") {
        const obsDate = normalizeIsoDate(cells[7]);
        const pct = parseFloatOrNull(cells[14]);
        const campus = nullableText(cells[2]) || "Campus not set";
        if (obsDate && /^\d{4}-\d{2}/.test(obsDate)) {
          const ym = obsDate.slice(0, 7);
          sheetObsByMonth.set(ym, (sheetObsByMonth.get(ym) || 0) + 1);
        }
        if (pct !== null) {
          const cur = sheetObsByCampus.get(campus) || { sum: 0, count: 0 };
          cur.sum += pct;
          cur.count += 1;
          sheetObsByCampus.set(campus, cur);
        }

        recordId =
          trimCell(cells[0]) || (await sha256Hex(`Observations:${sourceRow}:${trimCell(cells[1])}`));
        if (seenIdsInTab.has(recordId)) recordId = `${recordId}#r${sourceRow}`;
        seenIdsInTab.add(recordId);

        stmt = env.DB.prepare(
          `INSERT INTO observations (id, submitted_at, campus, section, teacher_name, rubric, observation_type, observed_date, time_in, time_out, observer_name, observer_title, score_earned, score_possible, percentage, indicators_rated, indicators_excluded, indicators_not_rated, general_remarks, subject, class_name, lesson_title, learners_count, rubric_pdf_url, row_hash, source_sheet, source_row, imported_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET submitted_at=excluded.submitted_at, campus=excluded.campus, section=excluded.section, teacher_name=excluded.teacher_name, rubric=excluded.rubric, observation_type=excluded.observation_type, observed_date=excluded.observed_date, time_in=excluded.time_in, time_out=excluded.time_out, observer_name=excluded.observer_name, observer_title=excluded.observer_title, score_earned=excluded.score_earned, score_possible=excluded.score_possible, percentage=excluded.percentage, indicators_rated=excluded.indicators_rated, indicators_excluded=excluded.indicators_excluded, indicators_not_rated=excluded.indicators_not_rated, general_remarks=excluded.general_remarks, subject=excluded.subject, class_name=excluded.class_name, lesson_title=excluded.lesson_title, learners_count=excluded.learners_count, rubric_pdf_url=excluded.rubric_pdf_url, row_hash=excluded.row_hash, source_sheet=excluded.source_sheet, source_row=excluded.source_row, imported_at=excluded.imported_at`
        ).bind(
          recordId,
          nullableText(cells[1]),
          nullableText(cells[2]),
          nullableText(cells[3]),
          nullableText(cells[4]),
          nullableText(cells[5]),
          nullableText(cells[6]),
          obsDate,
          nullableText(cells[8]),
          nullableText(cells[9]),
          nullableText(cells[10]),
          nullableText(cells[11]),
          parseFloatOrNull(cells[12]),
          parseFloatOrNull(cells[13]),
          pct,
          parseIntOrNull(cells[15]),
          parseIntOrNull(cells[16]),
          parseIntOrNull(cells[17]),
          nullableText(cells[18]),
          nullableText(cells[19]),
          nullableText(cells[20]),
          nullableText(cells[21]),
          parseIntOrNull(cells[22]),
          nullableText(cells[23]),
          rowHash,
          tabName,
          sourceRow,
          importedAt
        );
      } else if (tabName === "Details") {
        const obsId = trimCell(cells[0]) || `row_${sourceRow}`;
        recordId = await sha256Hex(`Details:${obsId}:${sourceRow}`);
        stmt = env.DB.prepare(
          `INSERT INTO observation_details (id, observation_id, observed_date, campus, section, teacher_name, observation_type, observer_name, domain, indicator, score, status, remark, subject, class_name, lesson_title, learners_count, row_hash, source_sheet, source_row, imported_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET observation_id=excluded.observation_id, observed_date=excluded.observed_date, campus=excluded.campus, section=excluded.section, teacher_name=excluded.teacher_name, observation_type=excluded.observation_type, observer_name=excluded.observer_name, domain=excluded.domain, indicator=excluded.indicator, score=excluded.score, status=excluded.status, remark=excluded.remark, subject=excluded.subject, class_name=excluded.class_name, lesson_title=excluded.lesson_title, learners_count=excluded.learners_count, row_hash=excluded.row_hash, source_sheet=excluded.source_sheet, source_row=excluded.source_row, imported_at=excluded.imported_at`
        ).bind(
          recordId,
          obsId,
          normalizeIsoDate(cells[1]),
          nullableText(cells[2]),
          nullableText(cells[3]),
          nullableText(cells[4]),
          nullableText(cells[5]),
          nullableText(cells[6]),
          nullableText(cells[7]),
          nullableText(cells[8]),
          parseFloatOrNull(cells[9]),
          nullableText(cells[10]),
          nullableText(cells[11]),
          nullableText(cells[12]),
          nullableText(cells[13]),
          nullableText(cells[14]),
          parseIntOrNull(cells[15]),
          rowHash,
          tabName,
          sourceRow,
          importedAt
        );
      } else if (tabName === "Observer Tracking") {
        recordId = await sha256Hex(`ObserverTracking:${sourceRow}`);
        stmt = env.DB.prepare(
          `INSERT INTO observer_tracking_legacy (id, observer_name, observed_date, campus, section, teacher_observed, observation_type, percentage, row_hash, source_sheet, source_row, imported_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET observer_name=excluded.observer_name, observed_date=excluded.observed_date, campus=excluded.campus, section=excluded.section, teacher_observed=excluded.teacher_observed, observation_type=excluded.observation_type, percentage=excluded.percentage, row_hash=excluded.row_hash, source_sheet=excluded.source_sheet, source_row=excluded.source_row, imported_at=excluded.imported_at`
        ).bind(
          recordId,
          nullableText(cells[0]),
          normalizeIsoDate(cells[1]),
          nullableText(cells[2]),
          nullableText(cells[3]),
          nullableText(cells[4]),
          nullableText(cells[5]),
          parseFloatOrNull(cells[6]),
          rowHash,
          tabName,
          sourceRow,
          importedAt
        );
      } else if (tabName === "Daily") {
        recordId = await sha256Hex(`Daily:${sourceRow}`);
        stmt = env.DB.prepare(
          `INSERT INTO daily_reports (id, submitted_at, officer_name, section, campus, section_visited, visit_date, reporting_time, late_buses_count, arrival_comments, routine_type, routine_start, routine_end, lessons_began, routine_comments, cleanliness, environment_comments, snack_supervised, lunch_supervised, home_time_supervised, breaks_comments, school_activity, activity_details, fewer_lessons_reason, general_notes, officer_email, lessons_observed, teachers_observed_text, rubric_links_text, book_scrutiny, book_scrutiny_notes, lesson_plans_rating, lesson_plans_notes, syllabus_coverage, syllabus_notes, follow_up_rating, follow_up_notes, red_flags, green_flags, pdf_url, teachers_absent_text, late_buses_text, is_non_observation, row_hash, source_sheet, source_row, imported_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET submitted_at=excluded.submitted_at, officer_name=excluded.officer_name, section=excluded.section, campus=excluded.campus, section_visited=excluded.section_visited, visit_date=excluded.visit_date, reporting_time=excluded.reporting_time, late_buses_count=excluded.late_buses_count, arrival_comments=excluded.arrival_comments, routine_type=excluded.routine_type, routine_start=excluded.routine_start, routine_end=excluded.routine_end, lessons_began=excluded.lessons_began, routine_comments=excluded.routine_comments, cleanliness=excluded.cleanliness, environment_comments=excluded.environment_comments, snack_supervised=excluded.snack_supervised, lunch_supervised=excluded.lunch_supervised, home_time_supervised=excluded.home_time_supervised, breaks_comments=excluded.breaks_comments, school_activity=excluded.school_activity, activity_details=excluded.activity_details, fewer_lessons_reason=excluded.fewer_lessons_reason, general_notes=excluded.general_notes, officer_email=excluded.officer_email, lessons_observed=excluded.lessons_observed, teachers_observed_text=excluded.teachers_observed_text, rubric_links_text=excluded.rubric_links_text, book_scrutiny=excluded.book_scrutiny, book_scrutiny_notes=excluded.book_scrutiny_notes, lesson_plans_rating=excluded.lesson_plans_rating, lesson_plans_notes=excluded.lesson_plans_notes, syllabus_coverage=excluded.syllabus_coverage, syllabus_notes=excluded.syllabus_notes, follow_up_rating=excluded.follow_up_rating, follow_up_notes=excluded.follow_up_notes, red_flags=excluded.red_flags, green_flags=excluded.green_flags, pdf_url=excluded.pdf_url, teachers_absent_text=excluded.teachers_absent_text, late_buses_text=excluded.late_buses_text, is_non_observation=excluded.is_non_observation, row_hash=excluded.row_hash, source_sheet=excluded.source_sheet, source_row=excluded.source_row, imported_at=excluded.imported_at`
        ).bind(
          recordId,
          nullableText(cells[0]),
          nullableText(cells[1]),
          nullableText(cells[2]),
          nullableText(cells[3]),
          nullableText(cells[4]),
          normalizeIsoDate(cells[5]),
          nullableText(cells[6]),
          parseIntOrNull(cells[7]),
          nullableText(cells[8]),
          nullableText(cells[9]),
          nullableText(cells[10]),
          nullableText(cells[11]),
          nullableText(cells[12]),
          nullableText(cells[13]),
          nullableText(cells[14]),
          nullableText(cells[15]),
          nullableText(cells[16]),
          nullableText(cells[17]),
          nullableText(cells[18]),
          nullableText(cells[19]),
          nullableText(cells[20]),
          nullableText(cells[21]),
          nullableText(cells[22]),
          nullableText(cells[23]),
          nullableText(cells[24]),
          parseIntOrNull(cells[25]),
          nullableText(cells[26]),
          nullableText(cells[27]),
          nullableText(cells[28]),
          nullableText(cells[29]),
          nullableText(cells[30]),
          nullableText(cells[31]),
          nullableText(cells[32]),
          nullableText(cells[33]),
          nullableText(cells[34]),
          nullableText(cells[35]),
          nullableText(cells[36]),
          nullableText(cells[37]),
          nullableText(cells[38]),
          nullableText(cells[39]),
          nullableText(cells[40]),
          isNonObsDailyRow(cells) ? 1 : 0,
          rowHash,
          tabName,
          sourceRow,
          importedAt
        );
      } else if (tabName === "Weekly") {
        recordId = await sha256Hex(`Weekly:${sourceRow}`);
        stmt = env.DB.prepare(
          `INSERT INTO weekly_reports (id, submitted_at, officer_name, section, week_start, week_end, lessons_observed, avg_score, late_buses, operational_overview, safety_issue, safety_action, academic_issue, academic_action, curriculum_issue, curriculum_action, systemic_weaknesses, training_conducted, recommendations, pacing_curriculum, commendations, officer_email, days_reported, red_flags, green_flags, actions_closed, pdf_url, status, staffing_issue, staffing_action, row_hash, source_sheet, source_row, imported_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET submitted_at=excluded.submitted_at, officer_name=excluded.officer_name, section=excluded.section, week_start=excluded.week_start, week_end=excluded.week_end, lessons_observed=excluded.lessons_observed, avg_score=excluded.avg_score, late_buses=excluded.late_buses, operational_overview=excluded.operational_overview, safety_issue=excluded.safety_issue, safety_action=excluded.safety_action, academic_issue=excluded.academic_issue, academic_action=excluded.academic_action, curriculum_issue=excluded.curriculum_issue, curriculum_action=excluded.curriculum_action, systemic_weaknesses=excluded.systemic_weaknesses, training_conducted=excluded.training_conducted, recommendations=excluded.recommendations, pacing_curriculum=excluded.pacing_curriculum, commendations=excluded.commendations, officer_email=excluded.officer_email, days_reported=excluded.days_reported, red_flags=excluded.red_flags, green_flags=excluded.green_flags, actions_closed=excluded.actions_closed, pdf_url=excluded.pdf_url, status=excluded.status, staffing_issue=excluded.staffing_issue, staffing_action=excluded.staffing_action, row_hash=excluded.row_hash, source_sheet=excluded.source_sheet, source_row=excluded.source_row, imported_at=excluded.imported_at`
        ).bind(
          recordId,
          nullableText(cells[0]),
          nullableText(cells[1]),
          nullableText(cells[2]),
          normalizeIsoDate(cells[3]),
          normalizeIsoDate(cells[4]),
          parseIntOrNull(cells[5]),
          parseFloatOrNull(cells[6]),
          parseIntOrNull(cells[7]),
          nullableText(cells[8]),
          nullableText(cells[9]),
          nullableText(cells[10]),
          nullableText(cells[11]),
          nullableText(cells[12]),
          nullableText(cells[13]),
          nullableText(cells[14]),
          nullableText(cells[15]),
          nullableText(cells[16]),
          nullableText(cells[17]),
          nullableText(cells[18]),
          nullableText(cells[19]),
          nullableText(cells[20]),
          parseIntOrNull(cells[21]),
          nullableText(cells[22]),
          nullableText(cells[23]),
          parseIntOrNull(cells[24]),
          nullableText(cells[25]),
          nullableText(cells[26]),
          nullableText(cells[27]),
          nullableText(cells[28]),
          rowHash,
          tabName,
          sourceRow,
          importedAt
        );
      } else if (tabName === "Monthly") {
        recordId = await sha256Hex(`Monthly:${sourceRow}`);
        stmt = env.DB.prepare(
          `INSERT INTO monthly_reports (id, submitted_at, officer_name, section, month, weeks_included, lessons_observed, avg_score, late_buses, overview, key_issues, actions_status, training, pacing_curriculum, commendations, priorities_next_month, officer_email, pdf_url, status, row_hash, source_sheet, source_row, imported_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET submitted_at=excluded.submitted_at, officer_name=excluded.officer_name, section=excluded.section, month=excluded.month, weeks_included=excluded.weeks_included, lessons_observed=excluded.lessons_observed, avg_score=excluded.avg_score, late_buses=excluded.late_buses, overview=excluded.overview, key_issues=excluded.key_issues, actions_status=excluded.actions_status, training=excluded.training, pacing_curriculum=excluded.pacing_curriculum, commendations=excluded.commendations, priorities_next_month=excluded.priorities_next_month, officer_email=excluded.officer_email, pdf_url=excluded.pdf_url, status=excluded.status, row_hash=excluded.row_hash, source_sheet=excluded.source_sheet, source_row=excluded.source_row, imported_at=excluded.imported_at`
        ).bind(
          recordId,
          nullableText(cells[0]),
          nullableText(cells[1]),
          nullableText(cells[2]),
          normalizeMonthKey(cells[3]),
          nullableText(cells[4]),
          parseIntOrNull(cells[5]),
          parseFloatOrNull(cells[6]),
          parseIntOrNull(cells[7]),
          nullableText(cells[8]),
          nullableText(cells[9]),
          nullableText(cells[10]),
          nullableText(cells[11]),
          nullableText(cells[12]),
          nullableText(cells[13]),
          nullableText(cells[14]),
          nullableText(cells[15]),
          nullableText(cells[16]),
          nullableText(cells[17]),
          rowHash,
          tabName,
          sourceRow,
          importedAt
        );
      } else if (tabName === "ActionPlans") {
        recordId =
          trimCell(cells[0]) || (await sha256Hex(`ActionPlans:${sourceRow}:${trimCell(cells[1])}`));
        if (seenIdsInTab.has(recordId)) recordId = `${recordId}#r${sourceRow}`;
        seenIdsInTab.add(recordId);

        stmt = env.DB.prepare(
          `INSERT INTO action_items (id, created_at, officer_name, officer_email, week_start, week_end, category, issue, action_plan, status, closed_on, owner_name, due_date, priority, last_updated, escalated, closure_note, campus, issue_title, action_title, source_type, source_ref, ai_suggested, safeguarding, row_hash, source_sheet, source_row, imported_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET created_at=excluded.created_at, officer_name=excluded.officer_name, officer_email=excluded.officer_email, week_start=excluded.week_start, week_end=excluded.week_end, category=excluded.category, issue=excluded.issue, action_plan=excluded.action_plan, status=excluded.status, closed_on=excluded.closed_on, owner_name=excluded.owner_name, due_date=excluded.due_date, priority=excluded.priority, last_updated=excluded.last_updated, escalated=excluded.escalated, closure_note=excluded.closure_note, campus=excluded.campus, issue_title=excluded.issue_title, action_title=excluded.action_title, source_type=excluded.source_type, source_ref=excluded.source_ref, ai_suggested=excluded.ai_suggested, safeguarding=excluded.safeguarding, row_hash=excluded.row_hash, source_sheet=excluded.source_sheet, source_row=excluded.source_row, imported_at=excluded.imported_at`
        ).bind(
          recordId,
          nullableText(cells[1]),
          nullableText(cells[2]),
          nullableText(cells[3]),
          normalizeIsoDate(cells[4]),
          normalizeIsoDate(cells[5]),
          nullableText(cells[6]),
          nullableText(cells[7]),
          nullableText(cells[8]),
          nullableText(cells[9]) || "Open",
          normalizeIsoDate(cells[10]),
          nullableText(cells[11]),
          normalizeIsoDate(cells[12]),
          nullableText(cells[13]) || "Medium",
          nullableText(cells[14]),
          nullableText(cells[15]),
          nullableText(cells[16]),
          nullableText(cells[17]),
          nullableText(cells[18]),
          nullableText(cells[19]),
          nullableText(cells[20]),
          nullableText(cells[21]),
          nullableText(cells[22]),
          nullableText(cells[23]),
          rowHash,
          tabName,
          sourceRow,
          importedAt
        );
      } else if (tabName === "Compiled") {
        recordId = trimCell(cells[0]) || (await sha256Hex(`Compiled:${sourceRow}`));
        if (seenIdsInTab.has(recordId)) recordId = `${recordId}#r${sourceRow}`;
        seenIdsInTab.add(recordId);

        stmt = env.DB.prepare(
          `INSERT INTO compiled_reports (id, created_at, report_type, period, scope, generated_by, doc_url, pdf_url, version, status, reviewed_by, reviewed_on, sent_by, sent_on, doc_id, updated_at, row_hash, source_sheet, source_row, imported_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET created_at=excluded.created_at, report_type=excluded.report_type, period=excluded.period, scope=excluded.scope, generated_by=excluded.generated_by, doc_url=excluded.doc_url, pdf_url=excluded.pdf_url, version=excluded.version, status=excluded.status, reviewed_by=excluded.reviewed_by, reviewed_on=excluded.reviewed_on, sent_by=excluded.sent_by, sent_on=excluded.sent_on, doc_id=excluded.doc_id, updated_at=excluded.updated_at, row_hash=excluded.row_hash, source_sheet=excluded.source_sheet, source_row=excluded.source_row, imported_at=excluded.imported_at`
        ).bind(
          recordId,
          nullableText(cells[1]),
          nullableText(cells[2]),
          nullableText(cells[3]),
          nullableText(cells[4]),
          nullableText(cells[5]),
          nullableText(cells[6]),
          nullableText(cells[7]),
          parseIntOrNull(cells[8]),
          nullableText(cells[9]) || "Draft",
          nullableText(cells[10]),
          nullableText(cells[11]),
          nullableText(cells[12]),
          nullableText(cells[13]),
          nullableText(cells[14]),
          nullableText(cells[15]),
          rowHash,
          tabName,
          sourceRow,
          importedAt
        );
      } else if (tabName === "Teachers") {
        const name = trimCell(cells[0]);
        if (!name) {
          rejectionReason = "empty_teacher_name";
        } else {
          const norm = normalizePersonKey(name);
          recordId = seenIdsInTab.has(norm) ? `${norm}#r${sourceRow}` : norm;
          seenIdsInTab.add(recordId);
          stmt = env.DB.prepare(
            `INSERT INTO teachers (id, name, normalized_name, campus, section, status, date_added, date_left, last_updated, updated_by, history_text, row_hash, source_sheet, source_row, imported_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET name=excluded.name, normalized_name=excluded.normalized_name, campus=excluded.campus, section=excluded.section, status=excluded.status, date_added=excluded.date_added, date_left=excluded.date_left, last_updated=excluded.last_updated, updated_by=excluded.updated_by, history_text=excluded.history_text, row_hash=excluded.row_hash, source_sheet=excluded.source_sheet, source_row=excluded.source_row, imported_at=excluded.imported_at`
          ).bind(
            recordId,
            name,
            norm,
            nullableText(cells[1]) || "Campus not set",
            nullableText(cells[2]),
            nullableText(cells[3]) || "Active",
            normalizeIsoDate(cells[4]),
            normalizeIsoDate(cells[5]),
            nullableText(cells[6]),
            nullableText(cells[7]),
            nullableText(cells[8]),
            rowHash,
            tabName,
            sourceRow,
            importedAt
          );
        }
      } else if (tabName === "Observers") {
        const name = trimCell(cells[0]);
        if (!name) {
          rejectionReason = "empty_observer_name";
        } else {
          const norm = normalizePersonKey(name);
          recordId = seenIdsInTab.has(norm) ? `${norm}#r${sourceRow}` : norm;
          seenIdsInTab.add(recordId);
          stmt = env.DB.prepare(
            `INSERT INTO observers (id, name, normalized_name, title, campus, status, also_written_as, lessons_observed, last_observation, updated_at, row_hash, source_sheet, source_row, imported_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET name=excluded.name, normalized_name=excluded.normalized_name, title=excluded.title, campus=excluded.campus, status=CASE WHEN lower(coalesce(observers.status,''))='removed' THEN observers.status ELSE excluded.status END, also_written_as=excluded.also_written_as, lessons_observed=excluded.lessons_observed, last_observation=excluded.last_observation, updated_at=excluded.updated_at, row_hash=excluded.row_hash, source_sheet=excluded.source_sheet, source_row=excluded.source_row, imported_at=excluded.imported_at`
          ).bind(
            recordId,
            name,
            norm,
            nullableText(cells[1]),
            nullableText(cells[2]),
            nullableText(cells[3]),
            nullableText(cells[4]),
            parseIntOrNull(cells[5]) ?? 0,
            normalizeIsoDate(cells[6]),
            nullableText(cells[7]),
            rowHash,
            tabName,
            sourceRow,
            importedAt
          );
        }
      } else if (tabName === "Workplans") {
        recordId = trimCell(cells[0]) || (await sha256Hex(`Workplans:${sourceRow}`));
        if (seenIdsInTab.has(recordId)) recordId = `${recordId}#r${sourceRow}`;
        seenIdsInTab.add(recordId);

        stmt = env.DB.prepare(
          `INSERT INTO workplans (id, officer_name, officer_email, section, work_date, day_name, location, campus, section_visited, focus_notes, source, file_url, updated_at, row_hash, source_sheet, source_row, imported_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET officer_name=excluded.officer_name, officer_email=excluded.officer_email, section=excluded.section, work_date=excluded.work_date, day_name=excluded.day_name, location=excluded.location, campus=excluded.campus, section_visited=excluded.section_visited, focus_notes=excluded.focus_notes, source=excluded.source, file_url=excluded.file_url, updated_at=excluded.updated_at, row_hash=excluded.row_hash, source_sheet=excluded.source_sheet, source_row=excluded.source_row, imported_at=excluded.imported_at`
        ).bind(
          recordId,
          nullableText(cells[1]),
          nullableText(cells[2]),
          nullableText(cells[3]),
          normalizeIsoDate(cells[4]),
          nullableText(cells[5]),
          nullableText(cells[6]),
          nullableText(cells[7]),
          nullableText(cells[8]),
          nullableText(cells[9]),
          nullableText(cells[10]),
          nullableText(cells[11]),
          nullableText(cells[12]),
          rowHash,
          tabName,
          sourceRow,
          importedAt
        );
      } else if (tabName === "AnalystReports") {
        recordId = trimCell(cells[0]) || (await sha256Hex(`AnalystReports:${sourceRow}`));
        if (seenIdsInTab.has(recordId)) recordId = `${recordId}#r${sourceRow}`;
        seenIdsInTab.add(recordId);

        stmt = env.DB.prepare(
          `INSERT INTO analyst_reports (id, uploaded_at, report_type, period_start, period_end, month, file_name, pdf_url, drive_file_id, uploaded_by, uploader_email, note, status, row_hash, source_sheet, source_row, imported_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET uploaded_at=excluded.uploaded_at, report_type=excluded.report_type, period_start=excluded.period_start, period_end=excluded.period_end, month=excluded.month, file_name=excluded.file_name, pdf_url=excluded.pdf_url, drive_file_id=excluded.drive_file_id, uploaded_by=excluded.uploaded_by, uploader_email=excluded.uploader_email, note=excluded.note, status=excluded.status, row_hash=excluded.row_hash, source_sheet=excluded.source_sheet, source_row=excluded.source_row, imported_at=excluded.imported_at`
        ).bind(
          recordId,
          nullableText(cells[1]),
          nullableText(cells[2]),
          normalizeIsoDate(cells[3]),
          normalizeIsoDate(cells[4]),
          normalizeMonthKey(cells[5]),
          nullableText(cells[6]),
          nullableText(cells[7]),
          nullableText(cells[8]),
          nullableText(cells[9]),
          nullableText(cells[10]),
          nullableText(cells[11]),
          nullableText(cells[12]),
          rowHash,
          tabName,
          sourceRow,
          importedAt
        );
      } else if (tabName === "EM_Autofill") {
        const month = normalizeMonthKey(cells[0]);
        const payload = trimCell(cells[3]);
        if (!month || !payload) {
          rejectionReason = "missing_month_or_payload_json";
        } else {
          recordId = month;
          stmt = env.DB.prepare(
            `INSERT INTO em_autofill_payloads (id, month, updated_at, updated_by, payload_json, row_hash, source_sheet, source_row, imported_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET month=excluded.month, updated_at=excluded.updated_at, updated_by=excluded.updated_by, payload_json=excluded.payload_json, row_hash=excluded.row_hash, source_sheet=excluded.source_sheet, source_row=excluded.source_row, imported_at=excluded.imported_at`
          ).bind(
            recordId,
            month,
            nullableText(cells[1]),
            nullableText(cells[2]),
            payload,
            rowHash,
            tabName,
            sourceRow,
            importedAt
          );
        }
      } else if (tabName === "AILog") {
        recordId = await sha256Hex(`AILog:${sourceRow}`);
        stmt = env.DB.prepare(
          `INSERT INTO ai_logs (id, timestamp, user_email, report_type, field_name, result, prompt_size_chars, row_hash, source_sheet, source_row, imported_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET timestamp=excluded.timestamp, user_email=excluded.user_email, report_type=excluded.report_type, field_name=excluded.field_name, result=excluded.result, prompt_size_chars=excluded.prompt_size_chars, row_hash=excluded.row_hash, source_sheet=excluded.source_sheet, source_row=excluded.source_row, imported_at=excluded.imported_at`
        ).bind(
          recordId,
          nullableText(cells[0]) || importedAt,
          nullableText(cells[1]),
          nullableText(cells[2]),
          nullableText(cells[3]),
          nullableText(cells[4]),
          parseIntOrNull(cells[5]) ?? 0,
          rowHash,
          tabName,
          sourceRow,
          importedAt
        );
      } else if (tabName === "Verification_Registry") {
        const verNo = trimCell(cells[0]);
        if (!verNo) {
          rejectionReason = "missing_verification_number";
        } else {
          recordId = verNo;
          stmt = env.DB.prepare(
            `INSERT INTO verification_registry (verification_no, copy_type, date_issued, observation_date, campus, section, teacher, subject, class_name, lesson_title, observer_name, observer_title, aggregate_score, percentage, status, notes, download_count, last_downloaded, row_hash, source_sheet, source_row, imported_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(verification_no) DO UPDATE SET copy_type=excluded.copy_type, date_issued=excluded.date_issued, observation_date=excluded.observation_date, campus=excluded.campus, section=excluded.section, teacher=excluded.teacher, subject=excluded.subject, class_name=excluded.class_name, lesson_title=excluded.lesson_title, observer_name=excluded.observer_name, observer_title=excluded.observer_title, aggregate_score=excluded.aggregate_score, percentage=excluded.percentage, status=excluded.status, notes=excluded.notes, download_count=excluded.download_count, last_downloaded=excluded.last_downloaded, row_hash=excluded.row_hash, source_sheet=excluded.source_sheet, source_row=excluded.source_row, imported_at=excluded.imported_at`
          ).bind(
            verNo,
            nullableText(cells[1]),
            nullableText(cells[2]),
            normalizeIsoDate(cells[3]),
            nullableText(cells[4]),
            nullableText(cells[5]),
            nullableText(cells[6]),
            nullableText(cells[7]),
            nullableText(cells[8]),
            nullableText(cells[9]),
            nullableText(cells[10]),
            nullableText(cells[11]),
            nullableText(cells[12]),
            nullableText(cells[13]),
            nullableText(cells[14]) || "Valid",
            nullableText(cells[15]),
            parseIntOrNull(cells[16]) ?? 0,
            nullableText(cells[17]),
            rowHash,
            tabName,
            sourceRow,
            importedAt
          );
        }
      } else if (tabName === "Verification_Log") {
        recordId = await sha256Hex(`VerificationLog:${sourceRow}`);
        stmt = env.DB.prepare(
          `INSERT INTO verification_logs (id, timestamp, checked_by, checker_email, input_entered, normalized_no, result, status, details, row_hash, source_sheet, source_row, imported_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET timestamp=excluded.timestamp, checked_by=excluded.checked_by, checker_email=excluded.checker_email, input_entered=excluded.input_entered, normalized_no=excluded.normalized_no, result=excluded.result, status=excluded.status, details=excluded.details, row_hash=excluded.row_hash, source_sheet=excluded.source_sheet, source_row=excluded.source_row, imported_at=excluded.imported_at`
        ).bind(
          recordId,
          nullableText(cells[0]),
          nullableText(cells[1]),
          nullableText(cells[2]),
          nullableText(cells[3]),
          nullableText(cells[4]),
          nullableText(cells[5]),
          nullableText(cells[6]),
          nullableText(cells[7]),
          rowHash,
          tabName,
          sourceRow,
          importedAt
        );
      }

      if (rejectionReason || !stmt) {
        stats.rejectedCount++;
        if (stats.rejectedReasons.length < 25) {
          stats.rejectedReasons.push({ sourceRow, reason: rejectionReason || "unsupported_row" });
        }
        continue;
      }

      const prev = existing.get(recordId);
      if (!prev) {
        stats.newCount++;
        if (!dryRun) stmts.push(stmt);
      } else if (prev.hash !== rowHash) {
        stats.changedCount++;
        if (!dryRun) stmts.push(stmt);
      } else {
        stats.unchangedCount++;
      }
    }

    if (!dryRun && stmts.length > 0) {
      await execBatched(env.DB, stmts);
    }

    if (!dryRun && (tabName === "Observations" || tabName === "Observers")) {
      await pruneStaleSheetRows(env.DB, tableName, pkCol, tabName, existing, seenIdsInTab);
    }

    sheetCounts.set(tabName, stats.totalSheetRows);
    tabStats.push(stats);
  }

  // Post-import comparison totals directly from D1 (only counts & campus/month aggregates; zero PII)
  const db = getDb(env.DB);
  const tabsCompared: ComparisonSummary["tabsCompared"] = [];
  for (const s of tabStats) {
    const cntRes = await env.DB.prepare(`SELECT COUNT(*) AS c FROM ${s.tableName}`).first<{ c: number }>();
    tabsCompared.push({
      tabName: s.tabName,
      sheetRows: s.totalSheetRows,
      d1Rows: Number(cntRes?.c ?? 0),
    });
  }

  const d1MonthRows = await db
    .select({
      month: sql<string>`substr(${schema.observations.observedDate}, 1, 7)`,
      cnt: sql<number>`count(*)`,
    })
    .from(schema.observations)
    .where(sql`${schema.observations.observedDate} IS NOT NULL AND length(${schema.observations.observedDate}) >= 7`)
    .groupBy(sql`substr(${schema.observations.observedDate}, 1, 7)`);

  const d1MonthMap = new Map<string, number>();
  for (const r of d1MonthRows) {
    if (r.month) d1MonthMap.set(r.month, Number(r.cnt));
  }

  const allMonths = Array.from(new Set([...sheetObsByMonth.keys(), ...d1MonthMap.keys()])).sort();
  const observationsByMonth = allMonths.map((month) => ({
    month,
    sheetCount: sheetObsByMonth.get(month) || 0,
    d1Count: d1MonthMap.get(month) || 0,
  }));

  const d1CampusRows = await db
    .select({
      campus: sql<string>`coalesce(${schema.observations.campus}, 'Campus not set')`,
      avgPct: sql<number>`avg(${schema.observations.percentage})`,
    })
    .from(schema.observations)
    .where(sql`${schema.observations.percentage} IS NOT NULL`)
    .groupBy(sql`coalesce(${schema.observations.campus}, 'Campus not set')`);

  const d1CampusMap = new Map<string, number>();
  for (const r of d1CampusRows) {
    if (r.campus && r.avgPct !== null) {
      d1CampusMap.set(r.campus, Math.round(Number(r.avgPct) * 10) / 10);
    }
  }

  const allCampuses = Array.from(new Set([...sheetObsByCampus.keys(), ...d1CampusMap.keys()])).sort();
  const avgScoreByCampus = allCampuses.map((campus) => {
    const s = sheetObsByCampus.get(campus);
    const sheetAvg = s && s.count > 0 ? Math.round((s.sum / s.count) * 10) / 10 : null;
    return {
      campus,
      sheetAvg,
      d1Avg: d1CampusMap.get(campus) ?? null,
    };
  });

  const comparison: ComparisonSummary = {
    tabsCompared,
    observationsByMonth,
    avgScoreByCampus,
    unmappedTabs,
  };

  const finishedAt = new Date().toISOString();
  const runId = crypto.randomUUID();
  await db.insert(schema.importRuns).values({
    id: runId,
    mode,
    triggeredBy: opts.triggeredBy,
    status: "ok",
    summaryJson: JSON.stringify(tabStats),
    comparisonJson: JSON.stringify(comparison),
    startedAt,
    finishedAt,
  });

  if (!opts.dryRun) {
    await recomputePeriodRollups(env.DB);
  }

  return {
    runId,
    mode,
    startedAt,
    finishedAt,
    tabStats,
    comparison,
  };
}
