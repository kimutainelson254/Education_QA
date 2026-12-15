import { NextRequest, NextResponse } from "next/server";
import { desc, like, or } from "drizzle-orm";
import { getDb } from "@/db";
import { actionItems, dailyReports, observations, teachers } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { requireAuthorizedUser } from "@/lib/auth/permissions";

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  const q = (request.nextUrl.searchParams.get("q") || "").trim();
  if (q.length < 2) {
    return NextResponse.json({ teachers: [], observations: [], actions: [], reports: [] });
  }

  const pattern = `%${q}%`;
  const db = getDb(env.DB);
  const canAllObs = auth.perms.has("all.observations") || auth.user.role === "HOD" || auth.user.role === "Education Manager";
  const canReports = auth.perms.has("reports") || auth.perms.has("tracker") || auth.user.role === "HOD";
  const canActions = canReports;
  const canSeeSafeguarding = auth.user.role === "HOD" || auth.user.role === "Education Manager";

  const [teacherRows, obsRows, actionRows, dailyRows] = await Promise.all([
    auth.perms.has("teachers") || canAllObs
      ? db
          .select({
            id: teachers.id,
            name: teachers.name,
            campus: teachers.campus,
            section: teachers.section,
            status: teachers.status,
          })
          .from(teachers)
          .where(or(like(teachers.name, pattern), like(teachers.campus, pattern)))
          .limit(5)
      : Promise.resolve([]),

    db
      .select({
        id: observations.id,
        teacherName: observations.teacherName,
        observerName: observations.observerName,
        campus: observations.campus,
        observedDate: observations.observedDate,
        percentage: observations.percentage,
        subject: observations.subject,
      })
      .from(observations)
      .where(
        or(
          like(observations.teacherName, pattern),
          like(observations.campus, pattern),
          like(observations.subject, pattern)
        )
      )
      .orderBy(desc(observations.observedDate))
      .limit(12),

    canActions
      ? db
          .select({
            id: actionItems.id,
            issueTitle: actionItems.issueTitle,
            issue: actionItems.issue,
            campus: actionItems.campus,
            status: actionItems.status,
            ownerName: actionItems.ownerName,
            safeguarding: actionItems.safeguarding,
          })
          .from(actionItems)
          .where(
            or(
              like(actionItems.issueTitle, pattern),
              like(actionItems.issue, pattern),
              like(actionItems.campus, pattern),
              like(actionItems.ownerName, pattern)
            )
          )
          .orderBy(desc(actionItems.createdAt))
          .limit(8)
      : Promise.resolve([]),

    canReports
      ? db
          .select({
            id: dailyReports.id,
            visitDate: dailyReports.visitDate,
            campus: dailyReports.campus,
            officerName: dailyReports.officerName,
            officerEmail: dailyReports.officerEmail,
          })
          .from(dailyReports)
          .where(or(like(dailyReports.campus, pattern), like(dailyReports.officerName, pattern)))
          .orderBy(desc(dailyReports.visitDate))
          .limit(8)
      : Promise.resolve([]),
  ]);

  const myNameLower = auth.user.name.trim().toLowerCase();
  const filteredObs = (canAllObs
    ? obsRows
    : obsRows.filter((o) => (o.observerName || "").trim().toLowerCase() === myNameLower)
  ).slice(0, 5);

  const filteredActions = actionRows
    .filter((a) => (a.safeguarding === "Yes" ? canSeeSafeguarding : true))
    .slice(0, 5);

  const filteredDaily = (auth.user.role === "HOD"
    ? dailyRows
    : dailyRows.filter(
        (d) =>
          (d.officerEmail || "").trim().toLowerCase() === auth.user.email ||
          (d.officerName || "").trim().toLowerCase() === myNameLower
      )
  ).slice(0, 5);

  return NextResponse.json({
    teachers: teacherRows,
    observations: filteredObs,
    actions: filteredActions,
    reports: filteredDaily,
  });
}
