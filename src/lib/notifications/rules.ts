import type { ReminderSettings } from "../settings/defaults.ts";
import {
  addDaysIso,
  computeActionOverdue,
  dayOfWeekUtc,
  isSchoolDay,
  lastWednesday,
  todayNairobiIso,
  weekStartFor,
} from "../qa/rules.ts";
import { formatDateDMY } from "../qa/date-format.ts";

export type ReminderType =
  | "daily_missing"
  | "weekly_due"
  | "weekly_overdue"
  | "monthly_due"
  | "monthly_overdue"
  | "action_due_soon"
  | "action_overdue"
  | "action_escalated"
  | "workplan_missing"
  | "invite_pending"
  | "hod_late_digest";

export interface ReminderCandidate {
  dedupeItemKey: string;
  recipientEmail: string;
  recipientName: string;
  recipientId?: string | null;
  type: ReminderType;
  title: string;
  body: string;
  link: string;
  priority: 1 | 2 | 3; // 1 = urgent/escalation, 2 = due today/overdue, 3 = upcoming/digest
}

export interface ReminderSnapshotInput {
  now?: Date;
  holidays?: string[];
  reminders: ReminderSettings;
  actionOverdueDays: number;
  users: Array<{
    id: string;
    email: string;
    name: string;
    role: string;
    status: string;
  }>;
  dailyTodayEmails: Set<string>;
  weeklyPeriodKeys: Set<string>; // `${email}:${weekStart}`
  monthlyPeriodKeys: Set<string>; // `${email}:${month}`
  nextWeekWorkplanEmails: Set<string>;
  openActions: Array<{
    id: string;
    ownerName: string | null;
    ownerEmail?: string | null;
    officerEmail?: string | null;
    campus: string | null;
    issueTitle: string | null;
    issue: string | null;
    createdAt: string | null;
    dueDate: string | null;
    status: string | null;
    closedOn: string | null;
    escalated: string | null;
  }>;
  pendingInvites: Array<{
    id: string;
    email: string;
    name: string;
    createdAt: string;
    expiresAt: string;
  }>;
}

export function eatHourFor(now = new Date()): number {
  return (now.getUTCHours() + 3) % 24;
}

export function eatMinuteFor(now = new Date()): number {
  return now.getUTCMinutes();
}

export function isEndOfMonthWindow(eatDate: string): boolean {
  const [y, m, d] = eatDate.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d >= lastDay - 2;
}

export function previousMonthKey(eatDate: string): string {
  const [y, m] = eatDate.split("-").map(Number);
  if (m === 1) return `${y - 1}-12`;
  return `${y}-${String(m - 1).padStart(2, "0")}`;
}

export function evaluateDueReminders(
  input: ReminderSnapshotInput,
  forceRun = false
): {
  eatDate: string;
  eatHour: number;
  skippedReason?: string;
  candidates: ReminderCandidate[];
} {
  const now = input.now ?? new Date();
  const eatDate = todayNairobiIso(now);
  const eatHour = eatHourFor(now);
  const holidays = input.holidays ?? [];

  if (!forceRun && !isSchoolDay(eatDate, holidays)) {
    return {
      eatDate,
      eatHour,
      skippedReason: "Non-school day (weekend or holiday in academic calendar).",
      candidates: [],
    };
  }

  const dow = dayOfWeekUtc(eatDate); // 0=Sun..6=Sat
  const curWeekStart = weekStartFor(eatDate);
  const prevWed = lastWednesday(eatDate);
  const prevWeekStart = weekStartFor(prevWed);
  const curMonth = eatDate.slice(0, 7);
  const prevMonth = previousMonthKey(eatDate);
  const r = input.reminders;
  const candidates: ReminderCandidate[] = [];

  const activeTeam = input.users.filter((u) => u.status === "Active");
  const hods = activeTeam.filter((u) => u.role === "HOD");
  const quasoStaff = activeTeam.filter((u) => u.role === "QUASO" || u.role === "HOD");
  const emailByName = new Map<string, string>();
  for (const u of activeTeam) {
    emailByName.set(u.name.trim().toLowerCase(), u.email.trim().toLowerCase());
  }

  const missingDailyNames: string[] = [];
  const missingWeeklyNames: string[] = [];

  // 1. Daily report not submitted (Sat..Wed at/after configured hour)
  if (r.dailyMissingEnabled && (forceRun || eatHour >= r.dailyMissingHourEat)) {
    for (const u of quasoStaff) {
      if (u.role === "HOD") continue;
      const email = u.email.trim().toLowerCase();
      if (!input.dailyTodayEmails.has(email)) {
        missingDailyNames.push(u.name);
        candidates.push({
          dedupeItemKey: `daily_missing:${eatDate}`,
          recipientEmail: email,
          recipientName: u.name,
          recipientId: u.id,
          type: "daily_missing",
          title: "Daily QA report not submitted yet",
          body: `No daily visit or non-observation report has been logged under your account for ${eatDate}.`,
          link: "/reports/daily",
          priority: 2,
        });
      }
    }
  }

  // 2. Weekly report due (Wed) & overdue (Sat..Tue for previous week)
  if (r.weeklyReminderEnabled && (forceRun || eatHour >= r.weeklyReminderHourEat)) {
    for (const u of quasoStaff) {
      const email = u.email.trim().toLowerCase();
      if (dow === 3 && !input.weeklyPeriodKeys.has(`${email}:${curWeekStart}`)) {
        candidates.push({
          dedupeItemKey: `weekly_due:${curWeekStart}`,
          recipientEmail: email,
          recipientName: u.name,
          recipientId: u.id,
          type: "weekly_due",
          title: "Weekly QA report due tomorrow (Thu 13:00 EAT)",
          body: `Week ${formatDateDMY(curWeekStart)} ends today (Wednesday). Compile and submit your weekly report before 13:00 EAT on Thursday.`,
          link: "/reports/weekly",
          priority: 2,
        });
      }
      if (dow !== 3 && !input.weeklyPeriodKeys.has(`${email}:${prevWeekStart}`)) {
        if (u.role === "QUASO") missingWeeklyNames.push(u.name);
        candidates.push({
          dedupeItemKey: `weekly_overdue:${prevWeekStart}`,
          recipientEmail: email,
          recipientName: u.name,
          recipientId: u.id,
          type: "weekly_overdue",
          title: `Overdue weekly report (${formatDateDMY(prevWeekStart)})`,
          body: `Your weekly QA report for week starting ${formatDateDMY(prevWeekStart)} has not been submitted yet.`,
          link: "/reports/weekly",
          priority: 1,
        });
      }
    }
  }

  // 3. Monthly report due (end of month) & overdue (first 5 days of month)
  if (r.monthlyReminderEnabled && (forceRun || eatHour >= r.monthlyReminderHourEat)) {
    const dayOfMonth = Number(eatDate.slice(8, 10));
    for (const u of quasoStaff) {
      const email = u.email.trim().toLowerCase();
      if (isEndOfMonthWindow(eatDate) && !input.monthlyPeriodKeys.has(`${email}:${curMonth}`)) {
        candidates.push({
          dedupeItemKey: `monthly_due:${curMonth}`,
          recipientEmail: email,
          recipientName: u.name,
          recipientId: u.id,
          type: "monthly_due",
          title: `Monthly QA report due for ${curMonth}`,
          body: `Please review monthly campus trends and file your ${curMonth} Monthly QA report.`,
          link: "/reports/monthly",
          priority: 2,
        });
      }
      if (dayOfMonth <= 5 && !input.monthlyPeriodKeys.has(`${email}:${prevMonth}`)) {
        candidates.push({
          dedupeItemKey: `monthly_overdue:${prevMonth}`,
          recipientEmail: email,
          recipientName: u.name,
          recipientId: u.id,
          type: "monthly_overdue",
          title: `Overdue monthly report (${prevMonth})`,
          body: `Your monthly QA report for ${prevMonth} is overdue. Submit it as soon as possible.`,
          link: "/reports/monthly",
          priority: 1,
        });
      }
    }
  }

  // 4. Action items due soon (11–13d), overdue (>=14d), and escalated to HOD
  if (r.actionOverdueEnabled && (forceRun || eatHour >= 9)) {
    let escalatedCount = 0;
    for (const a of input.openActions) {
      if ((a.status || "Open") === "Closed") continue;
      const st = computeActionOverdue(
        { status: a.status, createdAt: a.createdAt, closedOn: a.closedOn, dueDate: a.dueDate },
        eatDate,
        input.actionOverdueDays
      );
      const ownerEmail =
        (a.ownerEmail || "").trim().toLowerCase() ||
        emailByName.get((a.ownerName || "").trim().toLowerCase()) ||
        (a.officerEmail || "").trim().toLowerCase() ||
        "";

      if (st.overdue) {
        escalatedCount++;
        if (ownerEmail) {
          candidates.push({
            dedupeItemKey: `action_overdue:${a.id}`,
            recipientEmail: ownerEmail,
            recipientName: a.ownerName || "Officer",
            type: "action_overdue",
            title: `Overdue action item (${st.ageDays} days open)`,
            body: `${a.campus || "Campus"}: "${(a.issueTitle || a.issue || "Action item").slice(0, 90)}" is overdue and escalated to the Head of QA.`,
            link: "/actions",
            priority: 1,
          });
        }
      } else if (st.ageDays >= input.actionOverdueDays - 3) {
        if (ownerEmail) {
          candidates.push({
            dedupeItemKey: `action_due_soon:${a.id}`,
            recipientEmail: ownerEmail,
            recipientName: a.ownerName || "Officer",
            type: "action_due_soon",
            title: `Action item due within ${input.actionOverdueDays - st.ageDays} day(s)`,
            body: `${a.campus || "Campus"}: "${(a.issueTitle || a.issue || "Action item").slice(0, 90)}" will escalate after ${input.actionOverdueDays} days.`,
            link: "/actions",
            priority: 2,
          });
        }
      }
    }

    if (escalatedCount > 0) {
      for (const hod of hods) {
        candidates.push({
          dedupeItemKey: `action_escalated_summary:${eatDate}`,
          recipientEmail: hod.email.trim().toLowerCase(),
          recipientName: hod.name,
          recipientId: hod.id,
          type: "action_escalated",
          title: `${escalatedCount} overdue action item(s) escalated`,
          body: `${escalatedCount} open action item(s) have exceeded ${input.actionOverdueDays} days and require HOD follow-up.`,
          link: "/actions",
          priority: 1,
        });
      }
    }
  }

  // 5. Next week's workplan missing (Tue/Wed check)
  if (r.workplanMissingEnabled && (dow === 2 || dow === 3 || forceRun)) {
    const nextWeekStart = addDaysIso(curWeekStart, 7);
    for (const u of quasoStaff) {
      if (u.role === "HOD") continue;
      const email = u.email.trim().toLowerCase();
      if (!input.nextWeekWorkplanEmails.has(email)) {
        candidates.push({
          dedupeItemKey: `workplan_missing:${nextWeekStart}`,
          recipientEmail: email,
          recipientName: u.name,
          recipientId: u.id,
          type: "workplan_missing",
          title: `Next week workplan missing (${formatDateDMY(nextWeekStart)})`,
          body: `No campus schedule entries found for the week starting ${formatDateDMY(nextWeekStart)}. Add your slots or upload your workplan.`,
          link: "/workplans",
          priority: 3,
        });
      }
    }
  }

  // 6. Pending invitations older than 2 days -> alert HOD
  if (r.invitePendingEnabled && (forceRun || eatHour >= 9)) {
    const stale = input.pendingInvites.filter((inv) => {
      const createdDate = inv.createdAt.slice(0, 10);
      return addDaysIso(createdDate, 2) <= eatDate && inv.expiresAt > now.toISOString();
    });
    if (stale.length > 0) {
      for (const hod of hods) {
        candidates.push({
          dedupeItemKey: `invite_pending:${eatDate}`,
          recipientEmail: hod.email.trim().toLowerCase(),
          recipientName: hod.name,
          recipientId: hod.id,
          type: "invite_pending",
          title: `${stale.length} staff invitation(s) not yet accepted`,
          body: `${stale.map((s) => s.name).join(", ")} have not signed in yet. You can resend invitations under People & Access.`,
          link: "/people",
          priority: 3,
        });
      }
    }
  }

  // 7. Consolidated HOD late submission alert
  if (r.hodLateAlertEnabled && (missingDailyNames.length > 0 || missingWeeklyNames.length > 0)) {
    const parts: string[] = [];
    if (missingDailyNames.length > 0) {
      parts.push(`Daily pending (${formatDateDMY(eatDate)}): ${missingDailyNames.join(", ")}`);
    }
    if (missingWeeklyNames.length > 0) {
      parts.push(`Weekly overdue (${formatDateDMY(prevWeekStart)}): ${missingWeeklyNames.join(", ")}`);
    }
    for (const hod of hods) {
      candidates.push({
        dedupeItemKey: `hod_late_digest:${eatDate}`,
        recipientEmail: hod.email.trim().toLowerCase(),
        recipientName: hod.name,
        recipientId: hod.id,
        type: "hod_late_digest",
        title: "HOD Team Submission Alert",
        body: parts.join(" · "),
        link: "/department/tracker",
        priority: 1,
      });
    }
  }

  return { eatDate, eatHour, candidates };
}

/** Groups email notifications per recipient into a single digest when possible and respects daily quota. */
export function buildEmailDispatches(params: {
  items: Array<{
    recipientEmail: string;
    recipientName: string;
    title: string;
    body: string;
    link: string;
    priority: 1 | 2 | 3;
    type: ReminderType;
    digestOnly: boolean;
  }>;
  alreadySentToday: number;
  dailyLimit: number;
  baseUrl: string;
}): Array<{
  recipientEmail: string;
  priority: 1 | 2 | 3;
  subject: string;
  htmlBody: string;
  textBody: string;
  skipReason?: "quota";
}> {
  const byRecipient = new Map<string, typeof params.items>();
  for (const item of params.items) {
    const key = item.recipientEmail.toLowerCase();
    const list = byRecipient.get(key) || [];
    list.push(item);
    byRecipient.set(key, list);
  }

  const bundles = Array.from(byRecipient.entries()).map(([email, list]) => {
    list.sort((a, b) => a.priority - b.priority);
    const highestPriority = list[0].priority;
    const recipientName = list[0].recipientName;

    if (list.length === 1 && !list[0].digestOnly) {
      const only = list[0];
      return {
        recipientEmail: email,
        priority: only.priority,
        subject: `[ELM QA] ${only.title}`,
        textBody: `${only.title}\n\n${only.body}\n\nOpen: ${params.baseUrl}${only.link}`,
        htmlBody: `<div style="font-family:sans-serif;color:#18153A;max-width:560px"><h2 style="color:#1B1361;margin-bottom:8px">${only.title}</h2><p style="font-size:14px;line-height:1.5">${only.body}</p><p style="margin-top:16px"><a href="${params.baseUrl}${only.link}" style="background:#1B1361;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:13px">Open in ELM QA Dashboard</a></p></div>`,
      };
    }

    const lines = list.map((it) => `• ${it.title}: ${it.body} (${params.baseUrl}${it.link})`);
    const htmlRows = list
      .map(
        (it) =>
          `<li style="margin-bottom:10px"><strong>${it.title}</strong><br/><span style="color:#55536B">${it.body}</span><br/><a href="${params.baseUrl}${it.link}" style="color:#1B1361;font-size:12px">Open &rarr;</a></li>`
      )
      .join("");

    return {
      recipientEmail: email,
      priority: highestPriority,
      subject: `[ELM QA] Daily Digest (${list.length} items)`,
      textBody: `Hello ${recipientName},\n\nHere are your active ELM QA reminders:\n\n${lines.join("\n\n")}`,
      htmlBody: `<div style="font-family:sans-serif;color:#18153A;max-width:600px"><h2 style="color:#1B1361">ELM QA Daily Digest</h2><p style="font-size:14px">Hello ${recipientName}, here are your active items for today:</p><ul style="font-size:13px;line-height:1.5;padding-left:18px">${htmlRows}</ul></div>`,
    };
  });

  // Prioritize Priority 1 > 2 > 3 when daily email limit is near
  bundles.sort((a, b) => a.priority - b.priority);
  let remaining = Math.max(0, params.dailyLimit - params.alreadySentToday);

  return bundles.map((b) => {
    if (remaining > 0) {
      remaining--;
      return b;
    }
    return { ...b, skipReason: "quota" as const };
  });
}
