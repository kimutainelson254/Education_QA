import { desc, like } from "drizzle-orm";
import { getDb } from "@/db";
import {
  actionItems,
  analystReports,
  appSettings,
  compiledReports,
  dailyReports,
  emAutofillPayloads,
  invitations,
  monthlyReports,
  observationDetails,
  observations,
  observers,
  storedFileChunks,
  storedFiles,
  teachers,
  users,
  verificationLogs,
  verificationRegistry,
  weeklyReports,
  workplanMonthActivities,
  workplans,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { todayNairobiIso } from "@/lib/qa/rules";

const CHUNK_SIZE = 48_000;

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

/**
 * Exports all primary QA & configuration tables into a private D1 chunked JSON backup
 * (`quaso-backup-YYYY-MM-DD.json`) accessible strictly to active HOD accounts.
 */
export async function createFullTableBackup(
  d1: D1Database,
  triggeredBy: string
): Promise<{ fileId: string; fileName: string; sizeBytes: number; tableCounts: Record<string, number> }> {
  const db = getDb(d1);
  const nowIso = new Date().toISOString();
  const eatDate = todayNairobiIso();

  const [
    usersRows,
    invitationsRows,
    settingsRows,
    wpActRows,
    obsRows,
    detRows,
    dailyRows,
    weeklyRows,
    monthlyRows,
    actionRows,
    compiledRows,
    teacherRows,
    observerRows,
    workplanRows,
    analystRows,
    emRows,
    verRegRows,
    verLogRows,
  ] = await Promise.all([
    db.select().from(users),
    db.select().from(invitations),
    db.select().from(appSettings),
    db.select().from(workplanMonthActivities),
    db.select().from(observations),
    db.select().from(observationDetails),
    db.select().from(dailyReports),
    db.select().from(weeklyReports),
    db.select().from(monthlyReports),
    db.select().from(actionItems),
    db.select().from(compiledReports),
    db.select().from(teachers),
    db.select().from(observers),
    db.select().from(workplans),
    db.select().from(analystReports),
    db.select().from(emAutofillPayloads),
    db.select().from(verificationRegistry),
    db.select().from(verificationLogs),
  ]);

  const tables = {
    users: usersRows,
    invitations: invitationsRows,
    app_settings: settingsRows,
    workplan_month_activities: wpActRows,
    observations: obsRows,
    observation_details: detRows,
    daily_reports: dailyRows,
    weekly_reports: weeklyRows,
    monthly_reports: monthlyRows,
    action_items: actionRows,
    compiled_reports: compiledRows,
    teachers: teacherRows,
    observers: observerRows,
    workplans: workplanRows,
    analyst_reports: analystRows,
    em_autofill_payloads: emRows,
    verification_registry: verRegRows,
    verification_logs: verLogRows,
  };

  const tableCounts: Record<string, number> = {};
  for (const [k, list] of Object.entries(tables)) {
    tableCounts[k] = list.length;
  }

  const snapshot = JSON.stringify({
    exportedAt: nowIso,
    eatDate,
    triggeredBy,
    tableCounts,
    tables,
  });

  const fileId = crypto.randomUUID();
  const fileName = `quaso-backup-${eatDate}.json`;
  const sizeBytes = new TextEncoder().encode(snapshot).length;

  await db.insert(storedFiles).values({
    id: fileId,
    fileName,
    mimeType: "application/json",
    sizeBytes,
    uploadedByEmail: triggeredBy,
    createdAt: nowIso,
  });

  const b64 = utf8ToBase64(snapshot);
  for (let offset = 0, idx = 0; offset < b64.length; offset += CHUNK_SIZE, idx++) {
    await db.insert(storedFileChunks).values({
      id: `${fileId}:${idx}`,
      fileId,
      chunkIndex: idx,
      dataBase64: b64.slice(offset, offset + CHUNK_SIZE),
    });
  }

  await recordAudit(d1, {
    actorEmail: triggeredBy,
    action: "backup_snapshot_created",
    entityType: "stored_file",
    entityId: fileId,
    newValue: { fileName, sizeBytes, tableCounts },
  });

  return { fileId, fileName, sizeBytes, tableCounts };
}

export async function listBackupSnapshots(d1: D1Database) {
  const db = getDb(d1);
  return db
    .select()
    .from(storedFiles)
    .where(like(storedFiles.fileName, "quaso-backup-%"))
    .orderBy(desc(storedFiles.createdAt))
    .limit(12);
}
