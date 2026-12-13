import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { actionItems, analystReports, dailyReports, monthlyReports, users, weeklyReports } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { getAllSettings } from "@/lib/settings/store";
import { addDaysIso, computeActionOverdue, eachDayIso, todayNairobiIso, weekStartFor } from "@/lib/qa/rules";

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
  const [{ values: settings }, activeUsers, allDaily, allWeekly, allMonthly, allAnalyst, allActions] =
    await Promise.all([
      getAllSettings(env.DB),
      db.select().from(users).where(eq(users.status, "Active")),
      db.select().from(dailyReports),
      db.select().from(weeklyReports),
      db.select().from(monthlyReports),
      db.select().from(analystReports),
      db.select().from(actionItems),
    ]);

  const reportingTeam = activeUsers.filter((u) =>
    ["HOD", "QUASO", "Data Analyst"].includes(u.role)
  );

  const nowIso = new Date().toISOString();
  const weeklyDeadline = `${addDaysIso(end, 1)}T13:00:00+03:00`;
  const [ny, nm] = month.split("-").map(Number);
  const nextMonth = nm === 12 ? `${ny + 1}-01` : `${ny}-${String(nm + 1).padStart(2, "0")}`;
  const monthlyDeadline = `${nextMonth}-01T00:00:00+03:00`;

  const wOver = nowIso > weeklyDeadline;
  const mOver = nowIso > monthlyDeadline;

  const officers = reportingTeam.map((member) => {
    const emailNorm = member.email.trim().toLowerCase();
    const nameNorm = member.name.trim().toLowerCase();
    const isMatch = (rowEmail?: string | null, rowName?: string | null) =>
      (rowEmail || "").trim().toLowerCase() === emailNorm ||
      (rowName || "").trim().toLowerCase() === nameNorm;

    const dayEntries: Record<string, Array<{ campus: string; pdfUrl: string | null }>> = {};
    for (const d of allDaily) {
      if (!isMatch(d.officerEmail, d.officerName)) continue;
      if (!d.visitDate || d.visitDate < start || d.visitDate > end) continue;
      if (!dayEntries[d.visitDate]) dayEntries[d.visitDate] = [];
      dayEntries[d.visitDate].push({ campus: d.campus || "Visited", pdfUrl: d.pdfUrl || null });
    }

    if (member.role === "Data Analyst") {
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
