import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { auditLogs } from "@/db/schema";

const REDACTED_KEYS = new Set([
  "token",
  "tokenHash",
  "secret",
  "password",
  "pin",
  "apiKey",
  "GOOGLE_CLIENT_SECRET",
  "GOOGLE_SA_KEY",
  "SESSION_SECRET",
  "LLM_API_KEY",
]);

function sanitiseValue(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "string") return value;
  const cleaned = JSON.parse(
    JSON.stringify(value, (k, v) => (REDACTED_KEYS.has(k) ? "[REDACTED]" : v))
  );
  return JSON.stringify(cleaned);
}

export interface AuditEntryInput {
  actorUserId?: string | null;
  actorEmail?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  oldValue?: unknown;
  newValue?: unknown;
}

/** Records a permanent, sanitised audit entry in D1. */
export async function recordAudit(d1: D1Database, entry: AuditEntryInput): Promise<void> {
  try {
    const db = getDb(d1);
    await db.insert(auditLogs).values({
      id: crypto.randomUUID(),
      actorUserId: entry.actorUserId ?? null,
      actorEmail: entry.actorEmail ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      oldValueJson: sanitiseValue(entry.oldValue),
      newValueJson: sanitiseValue(entry.newValue),
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    // Audit logging must never leak secrets; surface concise error tag only.
    console.error("audit_write_failed", err instanceof Error ? err.message : "unknown");
  }
}

export interface AuditListQuery {
  action?: string;
  entityType?: string;
  limit?: number;
}

export async function listAuditLogs(d1: D1Database, query: AuditListQuery = {}) {
  const db = getDb(d1);
  const limit = Math.min(Math.max(query.limit ?? 100, 1), 250);

  if (query.action) {
    return db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, query.action))
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit);
  }
  if (query.entityType) {
    return db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entityType, query.entityType))
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit);
  }
  return db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(limit);
}
