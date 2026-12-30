import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  actionItems,
  analystReports,
  dailyReports,
  invitations,
  monthlyReports,
  notificationDeliveryLog,
  notificationPreferences,
  notifications,
  users,
  weeklyReports,
  workplans,
} from "@/db/schema";
import type { QuasoEnv } from "@/lib/env";
import {
  addDaysIso,
  evaluateSchoolClosureStatus,
  todayNairobiIso,
  weekStartFor,
} from "@/lib/qa/rules";
import { getAllSettings } from "@/lib/settings/store";
import {
  buildInvitationEmailContent,
  buildSignedMailerPayload,
  parseMailerResponse,
} from "./mailer";
import { buildEmailDispatches, evaluateDueReminders } from "./rules";

const DEFAULT_BASE_URL = "https://quaso-dashboard.kimutainelson254.workers.dev";

export async function getOrCreateUserPrefs(d1: D1Database, userEmail: string) {
  const db = getDb(d1);
  const email = userEmail.trim().toLowerCase();
  const rows = await db
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userEmail, email))
    .limit(1);
  if (rows[0]) return rows[0];

  const nowIso = new Date().toISOString();
  const defaults = {
    userEmail: email,
    inAppEnabled: true,
    emailEnabled: true,
    pushEnabled: false,
    digestOnly: false,
    updatedAt: nowIso,
  };
  await db.insert(notificationPreferences).values(defaults).onConflictDoNothing();
  return defaults;
}

export async function evaluateAndEnqueueReminders(
  env: QuasoEnv,
  options: { forceRun?: boolean; triggeredBy?: string } = {}
): Promise<{
  eatDate: string;
  skippedReason?: string;
  createdInApp: number;
  queuedEmails: number;
  skippedQuota: number;
}> {
  const db = getDb(env.DB);
  const now = new Date();
  const nowIso = now.toISOString();
  const eatDate = todayNairobiIso(now);
  const nextWeekStart = addDaysIso(weekStartFor(eatDate), 7);

  const [
    { values: settings },
    allUsers,
    todayDaily,
    allWeekly,
    allMonthly,
    allAnalyst,
    allActions,
    allInvites,
    allWorkplans,
    allPrefs,
    existingLogs,
  ] = await Promise.all([
    getAllSettings(env.DB),
    db.select().from(users),
    db.select().from(dailyReports).where(eq(dailyReports.visitDate, eatDate)),
    db.select().from(weeklyReports),
    db.select().from(monthlyReports),
    db.select().from(analystReports),
    db.select().from(actionItems),
    db.select().from(invitations),
    db.select().from(workplans),
    db.select().from(notificationPreferences),
    db.select().from(notificationDeliveryLog).where(eq(notificationDeliveryLog.eatDate, eatDate)),
  ]);

  const dailyTodayEmails = new Set(
    todayDaily.map((d) => (d.officerEmail || "").trim().toLowerCase()).filter(Boolean)
  );
  const weeklyPeriodKeys = new Set(
    allWeekly
      .filter((w) => w.officerEmail && w.weekStart)
      .map((w) => `${w.officerEmail!.trim().toLowerCase()}:${w.weekStart}`)
  );
  const monthlyPeriodKeys = new Set(
    allMonthly
      .filter((m) => m.officerEmail && m.month)
      .map((m) => `${m.officerEmail!.trim().toLowerCase()}:${m.month}`)
  );
  const analystWeeklyPeriods = new Set(
    allAnalyst
      .filter((a) => a.reportType === "Weekly" && a.periodStart)
      .map((a) => weekStartFor(a.periodStart!))
  );
  const analystMonthlyPeriods = new Set(
    allAnalyst
      .filter((a) => a.reportType === "Monthly" && a.month)
      .map((a) => a.month!)
  );
  const nextWeekWorkplanEmails = new Set(
    allWorkplans
      .filter((w) => w.officerEmail && w.workDate && w.workDate >= nextWeekStart)
      .map((w) => w.officerEmail!.trim().toLowerCase())
  );
  const pendingInvites = allInvites.filter((i) => !i.acceptedAt && !i.cancelledAt);

  const evalResult = evaluateDueReminders(
    {
      now,
      holidays: settings.academic_calendar.holidays,
      calendar: settings.academic_calendar,
      reminders: settings.reminders,
      actionOverdueDays: settings.thresholds.actionOverdueDays,
      users: allUsers,
      dailyTodayEmails,
      weeklyPeriodKeys,
      monthlyPeriodKeys,
      analystWeeklyPeriods,
      analystMonthlyPeriods,
      nextWeekWorkplanEmails,
      openActions: allActions,
      pendingInvites,
    },
    Boolean(options.forceRun)
  );

  if (evalResult.skippedReason) {
    return {
      eatDate,
      skippedReason: evalResult.skippedReason,
      createdInApp: 0,
      queuedEmails: 0,
      skippedQuota: 0,
    };
  }

  const prefMap = new Map(allPrefs.map((p) => [p.userEmail.trim().toLowerCase(), p]));
  const sentDedupeKeys = new Set(existingLogs.map((l) => l.dedupeKey));
  const alreadySentEmails = existingLogs.filter(
    (l) => l.channel === "email" && l.status === "Sent"
  ).length;

  let createdInApp = 0;
  const emailEligible: Array<{
    recipientEmail: string;
    recipientName: string;
    title: string;
    body: string;
    link: string;
    priority: 1 | 2 | 3;
    type: (typeof evalResult.candidates)[number]["type"];
    digestOnly: boolean;
    notificationId: string;
  }> = [];

  for (const c of evalResult.candidates) {
    const email = c.recipientEmail.toLowerCase();
    const pref = prefMap.get(email) || {
      inAppEnabled: true,
      emailEnabled: true,
      pushEnabled: false,
      digestOnly: false,
    };

    const inAppDedupe = `${eatDate}:in_app:${email}:${c.dedupeItemKey}`;
    const notifId = crypto.randomUUID();

    if (pref.inAppEnabled && !sentDedupeKeys.has(inAppDedupe)) {
      sentDedupeKeys.add(inAppDedupe);
      await db.insert(notifications).values({
        id: notifId,
        userEmail: email,
        userId: c.recipientId || null,
        type: c.type,
        title: c.title,
        body: c.body,
        link: c.link,
        priority: c.priority,
        channelsJson: JSON.stringify(pref.emailEnabled ? ["in_app", "email"] : ["in_app"]),
        createdAt: nowIso,
      });
      await db
        .insert(notificationDeliveryLog)
        .values({
          id: crypto.randomUUID(),
          dedupeKey: inAppDedupe,
          notificationId: notifId,
          recipientEmail: email,
          channel: "in_app",
          reminderType: c.type,
          eatDate,
          priority: c.priority,
          status: "Sent",
          attempts: 1,
          createdAt: nowIso,
          sentAt: nowIso,
        })
        .onConflictDoNothing();
      createdInApp++;
    }

    const emailDedupe = `${eatDate}:email:${email}:${c.dedupeItemKey}`;
    if (pref.emailEnabled && !sentDedupeKeys.has(emailDedupe)) {
      sentDedupeKeys.add(emailDedupe);
      await db
        .insert(notificationDeliveryLog)
        .values({
          id: crypto.randomUUID(),
          dedupeKey: emailDedupe,
          notificationId: notifId,
          recipientEmail: email,
          channel: "email",
          reminderType: c.type,
          eatDate,
          priority: c.priority,
          status: "Bundled",
          attempts: 1,
          createdAt: nowIso,
          sentAt: nowIso,
        })
        .onConflictDoNothing();

      emailEligible.push({
        recipientEmail: email,
        recipientName: c.recipientName,
        title: c.title,
        body: c.body,
        link: c.link,
        priority: c.priority,
        type: c.type,
        digestOnly: pref.digestOnly,
        notificationId: notifId,
      });
    }
  }

  const baseUrl = (env.APP_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, "");
  const dispatches = buildEmailDispatches({
    items: emailEligible,
    alreadySentToday: alreadySentEmails,
    dailyLimit: settings.reminders.dailyEmailLimit,
    baseUrl,
  });

  let queuedEmails = 0;
  let skippedQuota = 0;

  for (const d of dispatches) {
    const digestLogId = crypto.randomUUID();
    const digestDedupe = `${eatDate}:email_dispatch:${d.recipientEmail}:${Date.now()}:${digestLogId.slice(0, 6)}`;
    if (d.skipReason === "quota") {
      skippedQuota++;
      await db.insert(notificationDeliveryLog).values({
        id: digestLogId,
        dedupeKey: digestDedupe,
        recipientEmail: d.recipientEmail,
        channel: "email",
        reminderType: "email_digest",
        eatDate,
        priority: d.priority,
        status: "SkippedQuota",
        errorMessage: "Daily email limit reached; low-priority email deferred.",
        attempts: 0,
        createdAt: nowIso,
      });
      continue;
    }

    await db.insert(notificationDeliveryLog).values({
      id: digestLogId,
      dedupeKey: digestDedupe,
      recipientEmail: d.recipientEmail,
      channel: "email",
      reminderType: "email_digest",
      eatDate,
      priority: d.priority,
      status: "Queued",
      attempts: 0,
      createdAt: nowIso,
    });

    await env.JOBS.send({
      type: "deliver_email",
      deliveryLogId: digestLogId,
      recipientEmail: d.recipientEmail,
      subject: d.subject,
      htmlBody: d.htmlBody,
      textBody: d.textBody,
      priority: d.priority,
      triggeredBy: options.triggeredBy || "cron",
      createdAt: nowIso,
    });
    queuedEmails++;
  }

  return {
    eatDate,
    createdInApp,
    queuedEmails,
    skippedQuota,
  };
}

export async function deliverEmailJob(
  env: QuasoEnv,
  job: {
    deliveryLogId?: string;
    recipientEmail?: string;
    subject?: string;
    htmlBody?: string;
    textBody?: string;
  }
): Promise<void> {
  const db = getDb(env.DB);
  const nowIso = new Date().toISOString();
  const logId = job.deliveryLogId;

  if (!job.recipientEmail || !job.subject) return;

  if (!env.MAILER_URL || !env.MAILER_KEY) {
    if (logId) {
      await db
        .update(notificationDeliveryLog)
        .set({
          status: "DeferredNoMailer",
          errorMessage: "MAILER_URL and MAILER_KEY Worker secrets are not configured yet.",
          attempts: 1,
        })
        .where(eq(notificationDeliveryLog.id, logId));
    }
    return;
  }

  try {
    const signed = await buildSignedMailerPayload(env.MAILER_KEY, {
      to: job.recipientEmail,
      subject: job.subject,
      htmlBody: job.htmlBody || "",
      textBody: job.textBody || "",
      sentAt: nowIso,
    });

    const res = await fetch(env.MAILER_URL, {
      method: "POST",
      redirect: "follow",
      headers: {
        "Content-Type": "application/json",
        "X-Mailer-Key": env.MAILER_KEY,
        "X-ELM-Signature": signed.sig,
      },
      body: signed.payloadStr,
    });
    const rawText = await res.text();
    const parsed = parseMailerResponse(res.status, res.headers.get("content-type"), rawText);
    if (!parsed.ok) {
      throw new Error(parsed.error || `Mailer returned HTTP ${res.status}.`);
    }
    if (logId) {
      await db
        .update(notificationDeliveryLog)
        .set({ status: "Sent", sentAt: nowIso, errorMessage: null, attempts: 1 })
        .where(eq(notificationDeliveryLog.id, logId));
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Email delivery failed.";
    if (logId) {
      await db
        .update(notificationDeliveryLog)
        .set({ status: "Failed", errorMessage: msg.slice(0, 300), attempts: 1 })
        .where(eq(notificationDeliveryLog.id, logId));
    }
    throw err;
  }
}

export async function getUserNotificationsAndStatus(
  d1: D1Database,
  userEmail: string,
  includeHodLogs: boolean
) {
  const db = getDb(d1);
  const email = userEmail.trim().toLowerCase();
  const eatDate = todayNairobiIso();

  const [list, prefs, { values: settings }, logs] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(eq(notifications.userEmail, email))
      .orderBy(desc(notifications.createdAt))
      .limit(50),
    getOrCreateUserPrefs(d1, email),
    getAllSettings(d1),
    includeHodLogs
      ? db
          .select()
          .from(notificationDeliveryLog)
          .orderBy(desc(notificationDeliveryLog.createdAt))
          .limit(80)
      : Promise.resolve([]),
  ]);

  const closureStatus = evaluateSchoolClosureStatus({
    dateIso: eatDate,
    calendar: settings.academic_calendar,
  });

  const unreadCount = list.filter((n) => !n.readAt).length;
  const emailSentToday = logs.filter(
    (l) => l.eatDate === eatDate && l.channel === "email" && l.status === "Sent"
  ).length;
  const failedDeliveries = logs.filter(
    (l) => l.status === "Failed" || l.status === "DeferredNoMailer"
  );

  return {
    notifications: list,
    unreadCount,
    preferences: prefs,
    closureStatus,
    hodStatus: includeHodLogs
      ? {
          eatDate,
          emailSentToday,
          failedCount: failedDeliveries.length,
          recentDeliveries: logs,
        }
      : null,
  };
}

/** Lightweight bell summary for AppShell navigation (avoids reading preferences or delivery logs). */
export async function getUserNotificationSummary(
  d1: D1Database,
  userEmail: string
) {
  const db = getDb(d1);
  const email = userEmail.trim().toLowerCase();
  const eatDate = todayNairobiIso();

  const [list, { values: settings }] = await Promise.all([
    db
      .select({
        id: notifications.id,
        title: notifications.title,
        body: notifications.body,
        link: notifications.link,
        readAt: notifications.readAt,
      })
      .from(notifications)
      .where(eq(notifications.userEmail, email))
      .orderBy(desc(notifications.createdAt))
      .limit(20),
    getAllSettings(d1),
  ]);

  const closureStatus = evaluateSchoolClosureStatus({
    dateIso: eatDate,
    calendar: settings.academic_calendar,
  });

  return {
    notifications: list.slice(0, 5),
    unreadCount: list.filter((n) => !n.readAt).length,
    closureStatus,
  };
}

/**
 * Sends (or logs as DeferredNoMailer / Failed) a Google sign-in invitation email
 * so People & Access can immediately tell the HOD whether the invite email went out.
 */
export async function sendInvitationEmail(
  env: QuasoEnv,
  params: {
    invitationId: string;
    recipientEmail: string;
    recipientName: string;
    role: string;
    section?: string | null;
    sectionHead?: boolean;
    campusScope?: string | null;
    dailyTarget?: number | null;
    expiresAt: string;
    signInUrl: string;
    invitedByEmail: string;
  }
): Promise<{
  emailSent: boolean;
  emailStatus: "Sent" | "DeferredNoMailer" | "Failed";
  emailError: string | null;
}> {
  const db = getDb(env.DB);
  const nowIso = new Date().toISOString();
  const eatDate = todayNairobiIso();
  const logId = crypto.randomUUID();
  const recipientEmail = params.recipientEmail.trim().toLowerCase();
  const { subject, textBody, htmlBody } = buildInvitationEmailContent({
    recipientEmail,
    recipientName: params.recipientName,
    role: params.role,
    section: params.section,
    sectionHead: params.sectionHead,
    campusScope: params.campusScope,
    dailyTarget: params.dailyTarget,
    expiresAt: params.expiresAt,
    signInUrl: params.signInUrl,
    invitedByEmail: params.invitedByEmail,
  });

  await db.insert(notificationDeliveryLog).values({
    id: logId,
    dedupeKey: `${eatDate}:invite:${params.invitationId}:${Date.now()}:${logId.slice(0, 6)}`,
    recipientEmail,
    channel: "email",
    reminderType: "invitation_email",
    eatDate,
    priority: 1,
    status: "Queued",
    attempts: 0,
    createdAt: nowIso,
  });

  if (!env.MAILER_URL || !env.MAILER_KEY) {
    const reason = "School Apps Script mailer (MAILER_URL / MAILER_KEY) is not configured yet.";
    await db
      .update(notificationDeliveryLog)
      .set({ status: "DeferredNoMailer", errorMessage: reason, attempts: 1 })
      .where(eq(notificationDeliveryLog.id, logId));
    return { emailSent: false, emailStatus: "DeferredNoMailer", emailError: reason };
  }

  try {
    await deliverEmailJob(env, {
      deliveryLogId: logId,
      recipientEmail,
      subject,
      htmlBody,
      textBody,
    });
    return { emailSent: true, emailStatus: "Sent", emailError: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Email delivery failed.";
    return { emailSent: false, emailStatus: "Failed", emailError: msg };
  }
}

export async function sendTestMailerEmail(
  env: QuasoEnv,
  recipientEmail: string,
  recipientName: string,
  dashboardOrigin: string
): Promise<{
  emailSent: boolean;
  emailStatus: "Sent" | "DeferredNoMailer" | "Failed";
  emailError: string | null;
}> {
  const db = getDb(env.DB);
  const nowIso = new Date().toISOString();
  const eatDate = todayNairobiIso();
  const logId = crypto.randomUUID();
  const email = recipientEmail.trim().toLowerCase();

  const subject = "ELM QA Dashboard · Mailer Connection Test";
  const textBody = [
    `Hello ${recipientName},`,
    "",
    "This is a live test email from the ELM International Schools QA Dashboard.",
    "Your Apps Script Mailer connection is working and ready to send staff invitations and reminders.",
    "",
    `Dashboard: ${dashboardOrigin}`,
  ].join("\n");
  const htmlBody = `
    <div style="font-family:Arial,Helvetica,sans-serif;color:#18153A;max-width:560px;border:1px solid #E2E1EC;border-radius:12px;overflow:hidden">
      <div style="background:#1B1361;color:#FFFFFF;padding:16px 20px;font-weight:bold">
        ELM International Schools · Mailer Test
      </div>
      <div style="padding:20px;line-height:1.6;font-size:14px">
        <p style="margin-top:0">Hello <strong>${recipientName.replace(/</g, "&lt;")}</strong>,</p>
        <p>Your Apps Script Mailer connection is active and ready to send Google sign-in invitations and automated QA reminders.</p>
        <p style="font-size:12px;color:#55536B">Origin: ${dashboardOrigin.replace(/</g, "&lt;")}</p>
      </div>
    </div>
  `.trim();

  await db.insert(notificationDeliveryLog).values({
    id: logId,
    dedupeKey: `${eatDate}:mailer_test:${email}:${Date.now()}:${logId.slice(0, 6)}`,
    recipientEmail: email,
    channel: "email",
    reminderType: "mailer_test",
    eatDate,
    priority: 1,
    status: "Queued",
    attempts: 0,
    createdAt: nowIso,
  });

  if (!env.MAILER_URL || !env.MAILER_KEY) {
    const reason = "MAILER_URL and MAILER_KEY Worker secrets are not configured yet.";
    await db
      .update(notificationDeliveryLog)
      .set({ status: "DeferredNoMailer", errorMessage: reason, attempts: 1 })
      .where(eq(notificationDeliveryLog.id, logId));
    return { emailSent: false, emailStatus: "DeferredNoMailer", emailError: reason };
  }

  try {
    await deliverEmailJob(env, {
      deliveryLogId: logId,
      recipientEmail: email,
      subject,
      htmlBody,
      textBody,
    });
    return { emailSent: true, emailStatus: "Sent", emailError: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Test email failed.";
    return { emailSent: false, emailStatus: "Failed", emailError: msg };
  }
}
