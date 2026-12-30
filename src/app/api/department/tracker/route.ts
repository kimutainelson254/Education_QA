import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  actionItems,
  analystReports,
  dailyReports,
  invitations,
  monthlyReports,
  users,
  weeklyReports,
} from "@/db/schema";
import { getEnv } from "@/lib/env";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { getAllSettings } from "@/lib/settings/store";
import {
  addDaysIso,
  computeActionOverdue,
  countActiveSchoolDaysInMonth,
  eachDayIso,
  evaluateSchoolClosureStatus,
  isSchoolDay,
  monthlyDeadlineIso,
  todayNairobiIso,
  weekStartFor,
  weeklyDeadlineIso,
} from "@/lib/qa/rules";

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "tracker");
  if ("response" in auth) return auth.response;

  const today = todayNairobiIso();
  const reqWs = request.nextUrl.searchParams.get("weekStart");
  const start = weekStartFor(reqWs && /^\d{4}-\d{2}-\d{2}$/.test(reqWs) ? reqWs : today);
  const end = addDaysIso(start, 4);
  const month = end.slice(0, 7);
  const days = eachDayIso(start, end);

  const db = getDb(env.DB);
  const [
    { values: settings },
    activeUsers,
    allInvites,
    allDaily,
    allWeekly,
    allMonthly,
    allAnalyst,
    allActions,
  ] = await Promise.all([
    getAllSettings(env.DB),
    db
      .select({
        name: users.name,
        email: users.email,
        role: users.role,
        section: users.section,
      })
      .from(users)
      .where(eq(users.status, "Active")),
    db
      .select({
        name: invitations.name,
        email: invitations.email,
        role: invitations.role,
        section: invitations.section,
        acceptedAt: invitations.acceptedAt,
        cancelledAt: invitations.cancelledAt,
      })
      .from(invitations),
    db
      .select({
        officerName: dailyReports.officerName,
        officerEmail: dailyReports.officerEmail,
        section: dailyReports.section,
        visitDate: dailyReports.visitDate,
        campus: dailyReports.campus,
        pdfUrl: dailyReports.pdfUrl,
      })
      .from(dailyReports),
    db
      .select({
        officerName: weeklyReports.officerName,
        officerEmail: weeklyReports.officerEmail,
        section: weeklyReports.section,
        weekStart: weeklyReports.weekStart,
        status: weeklyReports.status,
        lessonsObserved: weeklyReports.lessonsObserved,
        avgScore: weeklyReports.avgScore,
        pdfUrl: weeklyReports.pdfUrl,
      })
      .from(weeklyReports),
    db
      .select({
        officerName: monthlyReports.officerName,
        officerEmail: monthlyReports.officerEmail,
        section: monthlyReports.section,
        month: monthlyReports.month,
        status: monthlyReports.status,
        pdfUrl: monthlyReports.pdfUrl,
      })
      .from(monthlyReports),
    db
      .select({
        reportType: analystReports.reportType,
        periodStart: analystReports.periodStart,
        periodEnd: analystReports.periodEnd,
        month: analystReports.month,
        uploadedBy: analystReports.uploadedBy,
        uploaderEmail: analystReports.uploaderEmail,
        status: analystReports.status,
        pdfUrl: analystReports.pdfUrl,
      })
      .from(analystReports),
    db
      .select({
        id: actionItems.id,
        campus: actionItems.campus,
        issueTitle: actionItems.issueTitle,
        issue: actionItems.issue,
        ownerName: actionItems.ownerName,
        officerName: actionItems.officerName,
        priority: actionItems.priority,
        status: actionItems.status,
        createdAt: actionItems.createdAt,
        closedOn: actionItems.closedOn,
        dueDate: actionItems.dueDate,
        safeguarding: actionItems.safeguarding,
        escalated: actionItems.escalated,
      })
      .from(actionItems),
  ]);

  interface TeamRosterEntry {
    name: string;
    email: string;
    role: string;
    section: string | null;
  }

  const teamMap = new Map<string, TeamRosterEntry>();
  const seenNames = new Set<string>();

  const registerMember = (entry: TeamRosterEntry) => {
    const cleanName = entry.name.trim();
    const cleanEmail = entry.email.trim().toLowerCase();
    if (!cleanName && !cleanEmail) return;
    const nameKey = cleanName.toLowerCase();
    if (cleanEmail && teamMap.has(cleanEmail)) return;
    if (nameKey && seenNames.has(nameKey)) {
      if (cleanEmail) {
        for (const [k, existing] of teamMap.entries()) {
          if (existing.name.trim().toLowerCase() === nameKey && !existing.email) {
            teamMap.delete(k);
            teamMap.set(cleanEmail, { ...existing, email: cleanEmail });
            return;
          }
        }
      }
      return;
    }
    const key = cleanEmail || `name:${nameKey}`;
    teamMap.set(key, {
      name: cleanName || cleanEmail,
      email: cleanEmail,
      role: entry.role,
      section: entry.section,
    });
    if (nameKey) seenNames.add(nameKey);
  };

  for (const u of activeUsers) {
    if (["HOD", "QUASO", "Data Analyst"].includes(u.role)) {
      registerMember({
        name: u.name,
        email: u.email,
        role: u.role,
        section: u.section,
      });
    }
  }

  for (const inv of allInvites) {
    if (!inv.acceptedAt && !inv.cancelledAt && ["HOD", "QUASO", "Data Analyst"].includes(inv.role)) {
      registerMember({
        name: inv.name,
        email: inv.email,
        role: `${inv.role} (Invited)`,
        section: inv.section,
      });
    }
  }

  for (const r of allDaily) {
    if (r.officerName || r.officerEmail) {
      registerMember({
        name: r.officerName || "",
        email: r.officerEmail || "",
        role: "QUASO",
        section: r.section || null,
      });
    }
  }
  for (const w of allWeekly) {
    if (w.officerName || w.officerEmail) {
      registerMember({
        name: w.officerName || "",
        email: w.officerEmail || "",
        role: "QUASO",
        section: w.section || null,
      });
    }
  }
  for (const m of allMonthly) {
    if (m.officerName || m.officerEmail) {
      registerMember({
        name: m.officerName || "",
        email: m.officerEmail || "",
        role: "QUASO",
        section: m.section || null,
      });
    }
  }
  for (const a of allAnalyst) {
    if (a.uploadedBy || a.uploaderEmail) {
      registerMember({
        name: a.uploadedBy || "Data Analyst",
        email: a.uploaderEmail || "",
        role: "Data Analyst",
        section: "Analytics",
      });
    }
  }

  const roleRank = (role: string) =>
    role.startsWith("HOD") ? 0 : role.startsWith("Data Analyst") ? 2 : 1;
  const reportingTeam = Array.from(teamMap.values()).sort(
    (a, b) => roleRank(a.role) - roleRank(b.role) || a.name.localeCompare(b.name)
  );

  const nowIso = new Date().toISOString();
  const weeklyDeadline = weeklyDeadlineIso(end);
  const monthlyDeadline = monthlyDeadlineIso(month);
  const cal = settings.academic_calendar;
  const closureStatus = evaluateSchoolClosureStatus({
    dateIso: today,
    calendar: cal,
  });
  const weekSchoolDays = eachDayIso(start, end, 7).filter((d) =>
    isSchoolDay(d, cal.holidays, cal)
  ).length;
  const monthSchoolDays = countActiveSchoolDaysInMonth(month, cal);

  const wOver = weekSchoolDays > 0 && nowIso > weeklyDeadline;
  const mOver = monthSchoolDays > 0 && nowIso > monthlyDeadline;

  const officers = reportingTeam.map((member) => {
    const emailNorm = member.email.trim().toLowerCase();
    const nameNorm = member.name.trim().toLowerCase();
    const isMatch = (rowEmail?: string | null, rowName?: string | null) =>
      (Boolean(emailNorm) && (rowEmail || "").trim().toLowerCase() === emailNorm) ||
      (Boolean(nameNorm) && (rowName || "").trim().toLowerCase() === nameNorm);

    const dayEntries: Record<string, Array<{ campus: string; pdfUrl: string | null }>> = {};
    for (const d of allDaily) {
      if (!isMatch(d.officerEmail, d.officerName)) continue;
      if (!d.visitDate || d.visitDate < start || d.visitDate > end) continue;
      if (!dayEntries[d.visitDate]) dayEntries[d.visitDate] = [];
      dayEntries[d.visitDate].push({ campus: d.campus || "Visited", pdfUrl: d.pdfUrl || null });
    }

    if (member.role.startsWith("Data Analyst")) {
      const aw = allAnalyst.find(
        (a) => a.reportType === "Weekly" && a.periodStart === start && a.periodEnd === end
      );
      const am = allAnalyst.find((a) => a.reportType === "Monthly" && a.month === month);
      return {
        name: member.name,
        email: member.email,
        role: member.role,
        section: member.section,
        noDaily: true,
        days: dayEntries,
        weekly: aw ? { status: aw.status || "Uploaded", pdfUrl: aw.pdfUrl } : null,
        weeklyMissing: aw ? null : wOver ? "Missing" : "Pending",
        monthly: am ? { status: am.status || "Uploaded", pdfUrl: am.pdfUrl } : null,
        monthlyMissing: am ? null : mOver ? "Missing" : "Pending",
      };
    }

    const wk = allWeekly.find(
      (w) => isMatch(w.officerEmail, w.officerName) && w.weekStart && weekStartFor(w.weekStart) === start
    );
    const mo = allMonthly.find(
      (m) => isMatch(m.officerEmail, m.officerName) && m.month === month
    );

    return {
      name: member.name,
      email: member.email,
      role: member.role,
      section: member.section,
      noDaily: false,
      days: dayEntries,
      weekly: wk
        ? {
            status: wk.status || "On time",
            lessons: wk.lessonsObserved,
            avg: wk.avgScore,
            pdfUrl: wk.pdfUrl,
          }
        : null,
      weeklyMissing: wk ? null : wOver ? "Missing" : "Pending",
      monthly: mo ? { status: mo.status || "On time", pdfUrl: mo.pdfUrl } : null,
      monthlyMissing: mo ? null : mOver ? "Missing" : "Pending",
    };
  });

  const canSeeSafeguarding =
    auth.user.role === "HOD" || auth.user.role === "Education Manager";
  const openActions = allActions.filter(
    (a) => (a.status || "Open") !== "Closed" && (canSeeSafeguarding || a.safeguarding !== "Yes")
  );
  const overdueDaysLimit = settings.thresholds.actionOverdueDays;
  const overdueActions = openActions
    .map((a) => {
      const st = computeActionOverdue(
        { status: a.status, createdAt: a.createdAt, closedOn: a.closedOn, dueDate: a.dueDate },
        today,
        overdueDaysLimit
      );
      return {
        row: a,
        overdue: st.overdue,
        daysOverdue: Math.max(1, st.ageDays - overdueDaysLimit),
      };
    })
    .filter((x) => x.overdue)
    .sort((a, b) => b.daysOverdue - a.daysOverdue);
  const escalatedCount = openActions.filter((a) => a.escalated === "Yes").length;

  return NextResponse.json({
    weekStart: start,
    weekEnd: end,
    month,
    today,
    days,
    weeklyDeadline,
    monthlyDeadline,
    closureStatus,
    weekSchoolDays,
    monthSchoolDays,
    escalations: {
      openCount: openActions.length,
      overdueCount: overdueActions.length,
      escalatedCount,
      topOverdue: overdueActions.slice(0, 6).map(({ row, daysOverdue }) => ({
        id: row.id,
        campus: row.campus,
        owner: row.ownerName,
        issue: row.issueTitle || row.issue,
        daysOverdue,
        escalated: row.escalated === "Yes",
      })),
    },
    officers,
  });
}
