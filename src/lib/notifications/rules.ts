import type { ReminderSettings } from "../settings/defaults.ts";
import {
  addDaysIso,
  computeActionOverdue,
  countActiveSchoolDaysInMonth,
  dayOfWeekUtc,
  eachDayIso,
  isHolidayDate,
  isSchoolDay,
  isWithinSemesterCalendar,
  lastWednesday,
  todayNairobiIso,
  weekStartFor,
  type AcademicCalendarInput,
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
  | "hod_late_digest"
  | "analyst_upload";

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
  calendar?: AcademicCalendarInput;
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
  analystWeeklyPeriods?: Set<string>; // `${weekStart}` uploaded in analyst_reports
  analystMonthlyPeriods?: Set<string>; // `${month}` uploaded in analyst_reports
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
  const eatMinute = eatMinuteFor(now);
  const eatMins = eatHour * 60 + eatMinute;
  const holidays = input.calendar?.holidays?.length
    ? input.calendar.holidays
    : (input.holidays ?? []);
  const holidayRanges = input.calendar?.holidayRanges ?? [];
  const inSemester = isWithinSemesterCalendar(eatDate, input.calendar);
  const isHoliday = isHolidayDate(eatDate, holidays, holidayRanges);
  const schoolDay = isSchoolDay(eatDate, holidays, input.calendar);

  const dow = dayOfWeekUtc(eatDate); // 0=Sun..6=Sat
  const dayOfMonth = Number(eatDate.slice(8, 10));
  const curWeekStart = weekStartFor(eatDate);
  const prevWed = lastWednesday(eatDate);
  const prevWeekStart = weekStartFor(prevWed);
  const curMonth = eatDate.slice(0, 7);
  const prevMonth = previousMonthKey(eatDate);
  const r = input.reminders;
  const candidates: ReminderCandidate[] = [];

  if (!forceRun && !inSemester) {
    return {
      eatDate,
      eatHour,
      skippedReason: "Schools closed (outside configured semester start/end dates).",
      candidates: [],
    };
  }
  if (!forceRun && isHoliday) {
    return {
      eatDate,
      eatHour,
      skippedReason: "School holiday or semester break in academic calendar.",
      candidates: [],
    };
  }

  // Weekly deadline is Thursday 13:30 EAT (30-min reminder at 13:00 EAT) and
  // Monthly deadline is 1st at 14:00 EAT (30-min reminder at 13:30 EAT), so allow
  // deadline evaluations on non-holiday Thursdays and the 1st of each month too.
  const runWeeklyDeadlineDay = !isHoliday && dow === 4;
  const runMonthlyDeadlineDay = !isHoliday && dayOfMonth === 1;
  if (!forceRun && !schoolDay && !runWeeklyDeadlineDay && !runMonthlyDeadlineDay) {
    return {
      eatDate,
      eatHour,
      skippedReason: "Non-school day (weekend or holiday in academic calendar).",
      candidates: [],
    };
  }

  const activeTeam = input.users.filter((u) => u.status === "Active");
  const hods = activeTeam.filter((u) => u.role === "HOD");
  const quasoStaff = activeTeam.filter((u) => u.role === "QUASO" || u.role === "HOD");
  const analystStaff = activeTeam.filter((u) => u.role === "Data Analyst");
  const emailByName = new Map<string, string>();
  for (const u of activeTeam) {
    emailByName.set(u.name.trim().toLowerCase(), u.email.trim().toLowerCase());
  }

  const missingDailyNames: string[] = [];
  const missingWeeklyNames: string[] = [];

  // 1. Daily report reminder (Sat..Wed, 30 min before 20:30 EAT deadline => 20:00 EAT)
  const dailyTriggerMins =
    r.dailyMissingHourEat && r.dailyMissingHourEat !== 15 ? r.dailyMissingHourEat * 60 : 20 * 60;
  if (r.dailyMissingEnabled && (forceRun || (schoolDay && eatMins >= dailyTriggerMins))) {
    const beforeDeadline = eatMins >= 20 * 60 && eatMins < 20 * 60 + 30;
    for (const u of quasoStaff) {
      if (u.role === "HOD") continue;
      const email = u.email.trim().toLowerCase();
      if (!input.dailyTodayEmails.has(email)) {
        missingDailyNames.push(u.name);
        candidates.push({
          dedupeItemKey: beforeDeadline ? `daily_30m:${eatDate}` : `daily_missing:${eatDate}`,
          recipientEmail: email,
          recipientName: u.name,
          recipientId: u.id,
          type: "daily_missing",
          title: beforeDeadline
            ? "Daily QA report due in 30 minutes (8:30 PM EAT)"
            : "Daily QA report missing (deadline 8:30 PM EAT)",
          body: beforeDeadline
            ? `30 minutes left to file your daily visit or non-observation report for ${formatDateDMY(eatDate)} before 8:30 PM EAT.`
            : `No daily visit or non-observation report has been logged under your account for ${formatDateDMY(eatDate)}.`,
          link: "/reports/daily",
          priority: beforeDeadline ? 1 : 2,
        });
      }
    }
  }

  // 2. Weekly report due (Wed heads-up, Thu 13:00 EAT 30-min reminder, Thu 13:30+ / Sat..Tue overdue)
  const prevWeekSchoolDays = eachDayIso(prevWeekStart, prevWed, 7).filter((d) =>
    isSchoolDay(d, holidays, input.calendar)
  ).length;
  const checkPrevWeekly = forceRun || prevWeekSchoolDays > 0;
  if (r.weeklyReminderEnabled) {
    for (const u of quasoStaff) {
      const email = u.email.trim().toLowerCase();
      if (
        (forceRun || (schoolDay && eatHour >= (r.weeklyReminderHourEat || 9))) &&
        dow === 3 &&
        !input.weeklyPeriodKeys.has(`${email}:${curWeekStart}`)
      ) {
        candidates.push({
          dedupeItemKey: `weekly_due:${curWeekStart}`,
          recipientEmail: email,
          recipientName: u.name,
          recipientId: u.id,
          type: "weekly_due",
          title: "Weekly QA report due tomorrow (Thu 1:30 PM EAT)",
          body: `Week ${formatDateDMY(curWeekStart)} ends today (Wednesday). Compile and submit your weekly report before 1:30 PM EAT on Thursday.`,
          link: "/reports/weekly",
          priority: 2,
        });
      }

      if (
        checkPrevWeekly &&
        (forceRun || (dow === 4 && !isHoliday && eatMins >= 13 * 60 && eatMins < 13 * 60 + 30)) &&
        !input.weeklyPeriodKeys.has(`${email}:${prevWeekStart}`)
      ) {
        candidates.push({
          dedupeItemKey: `weekly_30m:${prevWeekStart}`,
          recipientEmail: email,
          recipientName: u.name,
          recipientId: u.id,
          type: "weekly_due",
          title: "Weekly QA report due in 30 minutes (1:30 PM EAT)",
          body: `30 minutes remaining to submit your weekly QA report for week starting ${formatDateDMY(prevWeekStart)} before the 1:30 PM EAT deadline.`,
          link: "/reports/weekly",
          priority: 1,
        });
      }

      const weeklyPastDueWindow =
        checkPrevWeekly &&
        ((dow === 4 && !isHoliday && eatMins >= 13 * 60 + 30) ||
          (schoolDay && dow !== 3 && eatHour >= (r.weeklyReminderHourEat || 9)));
      if ((forceRun || weeklyPastDueWindow) && !input.weeklyPeriodKeys.has(`${email}:${prevWeekStart}`)) {
        if (u.role === "QUASO") missingWeeklyNames.push(u.name);
        candidates.push({
          dedupeItemKey: `weekly_overdue:${prevWeekStart}`,
          recipientEmail: email,
          recipientName: u.name,
          recipientId: u.id,
          type: "weekly_overdue",
          title: `Overdue weekly report (${formatDateDMY(prevWeekStart)})`,
          body: `Your weekly QA report for week starting ${formatDateDMY(prevWeekStart)} passed the Thursday 1:30 PM EAT deadline.`,
          link: "/reports/weekly",
          priority: 1,
        });
      }
    }

    // Data Analyst weekly reminders (Weekly upload only; never daily)
    const analystWeekly = input.analystWeeklyPeriods ?? new Set<string>();
    for (const u of analystStaff) {
      const email = u.email.trim().toLowerCase();
      if (
        (forceRun || (schoolDay && eatHour >= (r.weeklyReminderHourEat || 9))) &&
        dow === 3 &&
        !analystWeekly.has(curWeekStart)
      ) {
        candidates.push({
          dedupeItemKey: `analyst_weekly_due:${curWeekStart}`,
          recipientEmail: email,
          recipientName: u.name,
          recipientId: u.id,
          type: "weekly_due",
          title: "Weekly analysis upload due tomorrow (Thu 1:30 PM EAT)",
          body: `Week ${formatDateDMY(curWeekStart)} ends today (Wednesday). Upload your Weekly Data Analyst report before 1:30 PM EAT on Thursday.`,
          link: "/department/analyst",
          priority: 2,
        });
      }
      if (
        checkPrevWeekly &&
        (forceRun || (dow === 4 && !isHoliday && eatMins >= 13 * 60 && eatMins < 13 * 60 + 30)) &&
        !analystWeekly.has(prevWeekStart)
      ) {
        candidates.push({
          dedupeItemKey: `analyst_weekly_30m:${prevWeekStart}`,
          recipientEmail: email,
          recipientName: u.name,
          recipientId: u.id,
          type: "weekly_due",
          title: "Weekly analysis upload due in 30 minutes (1:30 PM EAT)",
          body: `30 minutes remaining to upload your Weekly Data Analyst report for week starting ${formatDateDMY(prevWeekStart)} before 1:30 PM EAT.`,
          link: "/department/analyst",
          priority: 1,
        });
      }
      const weeklyPastDueWindow =
        checkPrevWeekly &&
        ((dow === 4 && !isHoliday && eatMins >= 13 * 60 + 30) ||
          (schoolDay && dow !== 3 && eatHour >= (r.weeklyReminderHourEat || 9)));
      if ((forceRun || weeklyPastDueWindow) && !analystWeekly.has(prevWeekStart)) {
        candidates.push({
          dedupeItemKey: `analyst_weekly_overdue:${prevWeekStart}`,
          recipientEmail: email,
          recipientName: u.name,
          recipientId: u.id,
          type: "weekly_overdue",
          title: `Overdue weekly analysis upload (${formatDateDMY(prevWeekStart)})`,
          body: `Your Weekly Data Analyst report for week starting ${formatDateDMY(prevWeekStart)} passed the Thursday 1:30 PM EAT deadline.`,
          link: "/department/analyst",
          priority: 1,
        });
      }
    }
  }

  // 3. Monthly report due (end of month) + 30-min reminder on 1st at 13:30 EAT (deadline 14:00 EAT) + overdue
  const prevMonthSchoolDays = countActiveSchoolDaysInMonth(prevMonth, {
    ...(input.calendar || {}),
    holidays,
  });
  const checkPrevMonthly = forceRun || prevMonthSchoolDays > 0;
  if (r.monthlyReminderEnabled) {
    for (const u of quasoStaff) {
      const email = u.email.trim().toLowerCase();
      if (
        (forceRun || (schoolDay && eatHour >= (r.monthlyReminderHourEat || 9))) &&
        isEndOfMonthWindow(eatDate) &&
        !input.monthlyPeriodKeys.has(`${email}:${curMonth}`)
      ) {
        candidates.push({
          dedupeItemKey: `monthly_due:${curMonth}`,
          recipientEmail: email,
          recipientName: u.name,
          recipientId: u.id,
          type: "monthly_due",
          title: `Monthly QA report due 1st at 2:00 PM EAT (${curMonth})`,
          body: `Please review monthly campus trends and file your ${curMonth} Monthly QA report by 2:00 PM EAT on the 1st of next month.`,
          link: "/reports/monthly",
          priority: 2,
        });
      }

      if (
        checkPrevMonthly &&
        (forceRun || (dayOfMonth === 1 && !isHoliday && eatMins >= 13 * 60 + 30 && eatMins < 14 * 60)) &&
        !input.monthlyPeriodKeys.has(`${email}:${prevMonth}`)
      ) {
        candidates.push({
          dedupeItemKey: `monthly_30m:${prevMonth}`,
          recipientEmail: email,
          recipientName: u.name,
          recipientId: u.id,
          type: "monthly_due",
          title: `Monthly QA report due in 30 minutes (2:00 PM EAT)`,
          body: `30 minutes left to file your ${prevMonth} Monthly QA report before today's 2:00 PM EAT deadline.`,
          link: "/reports/monthly",
          priority: 1,
        });
      }

      const monthlyPastDueWindow =
        checkPrevMonthly &&
        ((dayOfMonth === 1 && !isHoliday && eatMins >= 14 * 60) ||
          (schoolDay && dayOfMonth >= 2 && dayOfMonth <= 5 && eatHour >= (r.monthlyReminderHourEat || 9)));
      if ((forceRun || monthlyPastDueWindow) && !input.monthlyPeriodKeys.has(`${email}:${prevMonth}`)) {
        candidates.push({
          dedupeItemKey: `monthly_overdue:${prevMonth}`,
          recipientEmail: email,
          recipientName: u.name,
          recipientId: u.id,
          type: "monthly_overdue",
          title: `Overdue monthly report (${prevMonth})`,
          body: `Your monthly QA report for ${prevMonth} passed the 1st-of-month 2:00 PM EAT deadline. Submit it as soon as possible.`,
          link: "/reports/monthly",
          priority: 1,
        });
      }
    }

    // Data Analyst monthly reminders (Monthly upload only)
    const analystMonthly = input.analystMonthlyPeriods ?? new Set<string>();
    for (const u of analystStaff) {
      const email = u.email.trim().toLowerCase();
      if (
        (forceRun || (schoolDay && eatHour >= (r.monthlyReminderHourEat || 9))) &&
        isEndOfMonthWindow(eatDate) &&
        !analystMonthly.has(curMonth)
      ) {
        candidates.push({
          dedupeItemKey: `analyst_monthly_due:${curMonth}`,
          recipientEmail: email,
          recipientName: u.name,
          recipientId: u.id,
          type: "monthly_due",
          title: `Monthly analysis upload due 1st at 2:00 PM EAT (${curMonth})`,
          body: `Upload your ${curMonth} Monthly Data Analyst report before 2:00 PM EAT on the 1st of next month.`,
          link: "/department/analyst",
          priority: 2,
        });
      }
      if (
        checkPrevMonthly &&
        (forceRun || (dayOfMonth === 1 && !isHoliday && eatMins >= 13 * 60 + 30 && eatMins < 14 * 60)) &&
        !analystMonthly.has(prevMonth)
      ) {
        candidates.push({
          dedupeItemKey: `analyst_monthly_30m:${prevMonth}`,
          recipientEmail: email,
          recipientName: u.name,
          recipientId: u.id,
          type: "monthly_due",
          title: "Monthly analysis upload due in 30 minutes (2:00 PM EAT)",
          body: `30 minutes remaining to upload your ${prevMonth} Monthly Data Analyst report before 2:00 PM EAT.`,
          link: "/department/analyst",
          priority: 1,
        });
      }
      const monthlyPastDueWindow =
        checkPrevMonthly &&
        ((dayOfMonth === 1 && !isHoliday && eatMins >= 14 * 60) ||
          (schoolDay && dayOfMonth >= 2 && dayOfMonth <= 5 && eatHour >= (r.monthlyReminderHourEat || 9)));
      if ((forceRun || monthlyPastDueWindow) && !analystMonthly.has(prevMonth)) {
        candidates.push({
          dedupeItemKey: `analyst_monthly_overdue:${prevMonth}`,
          recipientEmail: email,
          recipientName: u.name,
          recipientId: u.id,
          type: "monthly_overdue",
          title: `Overdue monthly analysis upload (${prevMonth})`,
          body: `Your ${prevMonth} Monthly Data Analyst report passed the 1st-of-month 2:00 PM EAT deadline.`,
          link: "/department/analyst",
          priority: 1,
        });
      }
    }
  }

  // 4. Action items due soon (11–13d), overdue (>=14d), and escalated to HOD
  if (r.actionOverdueEnabled && (forceRun || (schoolDay && eatHour >= 9))) {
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
  if (r.workplanMissingEnabled && (forceRun || (schoolDay && (dow === 2 || dow === 3)))) {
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
  if (r.invitePendingEnabled && (forceRun || (schoolDay && eatHour >= 9))) {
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
  if (r.hodLateAlertEnabled && (schoolDay || runWeeklyDeadlineDay) && (missingDailyNames.length > 0 || missingWeeklyNames.length > 0)) {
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
