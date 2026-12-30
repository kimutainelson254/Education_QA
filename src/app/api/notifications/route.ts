import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  notificationDeliveryLog,
  notificationPreferences,
  notifications,
} from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import {
  evaluateAndEnqueueReminders,
  getUserNotificationSummary,
  getUserNotificationsAndStatus,
} from "@/lib/notifications/service";

const PatchNotifSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("mark_read"),
    id: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal("mark_all_read"),
  }),
  z.object({
    action: z.literal("save_preferences"),
    inAppEnabled: z.boolean(),
    emailEnabled: z.boolean(),
    pushEnabled: z.boolean(),
    digestOnly: z.boolean(),
  }),
]);

const PostNotifSchema = z.object({
  action: z.enum(["evaluate_now", "retry_failed"]),
  forceRun: z.boolean().optional().default(false),
});

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  if (request.nextUrl.searchParams.get("summary") === "1") {
    const summary = await getUserNotificationSummary(env.DB, auth.user.email);
    return NextResponse.json(summary);
  }

  const isHod = auth.user.role === "HOD";
  const payload = await getUserNotificationsAndStatus(env.DB, auth.user.email, isHod);

  return NextResponse.json({
    ...payload,
    mailerConfigured: Boolean(env.MAILER_URL && env.MAILER_KEY),
  });
}

export async function PATCH(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = PatchNotifSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid notification action." }, { status: 400 });
  }

  const db = getDb(env.DB);
  const email = auth.user.email.trim().toLowerCase();
  const nowIso = new Date().toISOString();

  if (parsed.data.action === "mark_read") {
    await db
      .update(notifications)
      .set({ readAt: nowIso })
      .where(
        and(eq(notifications.id, parsed.data.id), eq(notifications.userEmail, email))
      );
    return NextResponse.json({ ok: true });
  }

  if (parsed.data.action === "mark_all_read") {
    await db
      .update(notifications)
      .set({ readAt: nowIso })
      .where(and(eq(notifications.userEmail, email), isNull(notifications.readAt)));
    return NextResponse.json({ ok: true, message: "All notifications marked as read." });
  }

  if (auth.user.role !== "HOD") {
    return NextResponse.json(
      { error: "Only the Head of QA can configure notification delivery channels." },
      { status: 403 }
    );
  }

  const p = parsed.data;
  await db
    .insert(notificationPreferences)
    .values({
      userEmail: email,
      inAppEnabled: p.inAppEnabled,
      emailEnabled: p.emailEnabled,
      pushEnabled: p.pushEnabled,
      digestOnly: p.digestOnly,
      updatedAt: nowIso,
    })
    .onConflictDoUpdate({
      target: notificationPreferences.userEmail,
      set: {
        inAppEnabled: p.inAppEnabled,
        emailEnabled: p.emailEnabled,
        pushEnabled: p.pushEnabled,
        digestOnly: p.digestOnly,
        updatedAt: nowIso,
      },
    });

  return NextResponse.json({ ok: true, message: "Saved your notification channel preferences." });
}

export async function POST(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  if (auth.user.role !== "HOD") {
    return NextResponse.json(
      { error: "Only the Head of QA can run or retry department reminder jobs." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = PostNotifSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid reminder command." }, { status: 400 });
  }

  if (parsed.data.action === "evaluate_now") {
    const result = await evaluateAndEnqueueReminders(env, {
      forceRun: parsed.data.forceRun,
      triggeredBy: auth.user.email,
    });
    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "reminders_evaluated",
      entityType: "notifications",
      entityId: result.eatDate,
      newValue: result,
    });

    const msg = result.skippedReason
      ? result.skippedReason
      : `Created ${result.createdInApp} in-app alerts and queued ${result.queuedEmails} emails (${result.skippedQuota} deferred by quota).`;
    return NextResponse.json({ ok: true, result, message: msg });
  }

  const db = getDb(env.DB);
  const failed = await db
    .select()
    .from(notificationDeliveryLog)
    .where(eq(notificationDeliveryLog.status, "Failed"));

  const nowIso = new Date().toISOString();
  let retried = 0;
  for (const row of failed) {
    if (row.channel !== "email") continue;
    await db
      .update(notificationDeliveryLog)
      .set({ status: "Queued", errorMessage: null })
      .where(eq(notificationDeliveryLog.id, row.id));
    await env.JOBS.send({
      type: "deliver_email",
      deliveryLogId: row.id,
      recipientEmail: row.recipientEmail,
      subject: `[ELM QA] Reminder Retry (${row.reminderType})`,
      htmlBody: `<p>Please open the ELM QA Dashboard to review your pending ${row.reminderType} reminder.</p>`,
      textBody: `Please open the ELM QA Dashboard to review your pending ${row.reminderType} reminder.`,
      priority: row.priority,
      triggeredBy: `retry:${auth.user.email}`,
      createdAt: nowIso,
    });
    retried++;
  }

  return NextResponse.json({
    ok: true,
    message: retried
      ? `Re-queued ${retried} failed email delivery job(s).`
      : "No failed email deliveries need retrying.",
  });
}
