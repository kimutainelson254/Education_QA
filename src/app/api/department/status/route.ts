import { desc, eq, isNull } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import {
  importRuns,
  notificationDeliveryLog,
  periodRollups,
  queueProbeLogs,
  sessions,
  storedFiles,
} from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { recomputePeriodRollups } from "@/lib/qa/rollups";

const PostStatusActionSchema = z.object({
  action: z.enum(["recompute_rollups", "enqueue_sync"]),
});

export async function GET() {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  if (auth.user.role !== "HOD") {
    return NextResponse.json(
      { error: "System health and queue status are restricted to the Head of QA." },
      { status: 403 }
    );
  }

  const db = getDb(env.DB);
  const [recentImports, rollupRows, deliveries, probeRows, fileRows, activeSessions] =
    await Promise.all([
      db.select().from(importRuns).orderBy(desc(importRuns.startedAt)).limit(8),
      db.select().from(periodRollups).orderBy(desc(periodRollups.periodKey)).limit(16),
      db.select().from(notificationDeliveryLog).orderBy(desc(notificationDeliveryLog.createdAt)).limit(40),
      db.select().from(queueProbeLogs).orderBy(desc(queueProbeLogs.processedAt)).limit(10),
      db.select({ id: storedFiles.id, sizeBytes: storedFiles.sizeBytes }).from(storedFiles),
      db.select({ id: sessions.id }).from(sessions).where(isNull(sessions.revokedAt)),
    ]);

  const failedDeliveries = deliveries.filter((d) => d.status === "Failed");
  const deferredDeliveries = deliveries.filter((d) => d.status === "DeferredNoMailer");
  const sentDeliveries = deliveries.filter((d) => d.status === "Sent");

  const storageBytes = fileRows.reduce((s, f) => s + Number(f.sizeBytes || 0), 0);

  return NextResponse.json({
    imports: recentImports.map((r) => ({
      id: r.id,
      mode: r.mode,
      triggeredBy: r.triggeredBy,
      status: r.status,
      startedAt: r.startedAt,
      finishedAt: r.finishedAt,
    })),
    rollups: {
      count: rollupRows.length,
      latestComputedAt: rollupRows[0]?.computedAt || null,
      recent: rollupRows.slice(0, 8).map((r) => {
        try {
          return JSON.parse(r.summaryJson);
        } catch {
          return { periodType: r.periodType, periodKey: r.periodKey, lessons: 0, avgScorePct: null };
        }
      }),
    },
    queues: {
      probesCount: probeRows.length,
      recentProbes: probeRows.slice(0, 5),
      sentEmails: sentDeliveries.length,
      failedEmails: failedDeliveries.length,
      deferredEmails: deferredDeliveries.length,
      recentFailures: [...failedDeliveries, ...deferredDeliveries].slice(0, 8),
    },
    capacity: {
      storedFilesCount: fileRows.length,
      storedFilesKb: Math.round(storageBytes / 1024),
      activeSessionsCount: activeSessions.length,
    },
  });
}

export async function POST(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  if (auth.user.role !== "HOD") {
    return NextResponse.json(
      { error: "Only the Head of QA can run system maintenance tasks." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = PostStatusActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Unsupported status action." }, { status: 400 });
  }

  if (parsed.data.action === "recompute_rollups") {
    const res = await recomputePeriodRollups(env.DB);
    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "period_rollups_recomputed",
      entityType: "period_rollups",
      entityId: res.computedAt,
      newValue: res,
    });
    return NextResponse.json({
      ok: true,
      message: `Pre-computed ${res.weeksUpdated} weekly and ${res.monthsUpdated} monthly rollups.`,
    });
  }

  await env.JOBS.send({
    type: "sync_sheets",
    triggeredBy: auth.user.email,
    createdAt: new Date().toISOString(),
  });
  return NextResponse.json({
    ok: true,
    message: "Queued background Google Sheet sync + rollup refresh.",
  });
}
