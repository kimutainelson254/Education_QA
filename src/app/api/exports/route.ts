import { NextRequest, NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { actionItems, teachers } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { getAllSettings } from "@/lib/settings/store";
import { queryScopedObservations } from "@/lib/qa/observations-query";

export function csvCell(raw: unknown): string {
  let s = raw === null || raw === undefined ? "" : String(raw);
  if (/^[=+\-@]/.test(s) && !/^[-+]?\d+(\.\d+)?$/.test(s)) {
    s = `'${s}`;
  }
  return `"${s.replace(/"/g, '""')}"`;
}

export function buildCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvCell).join(",")];
  for (const r of rows) lines.push(r.map(csvCell).join(","));
  return lines.join("\r\n");
}

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  if (env.AUTH_LIMITER) {
    const { success } = await env.AUTH_LIMITER.limit({ key: `export:${auth.user.id}` });
    if (!success) {
      return NextResponse.json(
        { error: "Too many export downloads requested. Wait a moment and try again." },
        { status: 429 }
      );
    }
  }

  const type = (request.nextUrl.searchParams.get("type") || "").toLowerCase();
  const db = getDb(env.DB);
  const dateStamp = new Date().toISOString().slice(0, 10);

  if (type === "observations") {
    const allowed =
      auth.user.role === "HOD" ||
      auth.user.role === "Education Manager" ||
      auth.perms.has("all.observations") ||
      auth.perms.has("lesson.observation");
    if (!allowed) {
      return NextResponse.json({ error: "Access denied to export observations." }, { status: 403 });
    }

    const sp = request.nextUrl.searchParams;
    const { values: settings } = await getAllSettings(env.DB);
    const { rows: allObs } = await queryScopedObservations(
      db,
      settings,
      auth.user,
      auth.perms,
      {
        q: sp.get("q") || "",
        campus: sp.get("campus") || "",
        band: sp.get("band") || "",
        from: sp.get("from") || "",
        to: sp.get("to") || "",
        observer: sp.get("observer") || "",
        limit: 5000,
      }
    );

    const csv = buildCsv(
      [
        "ID",
        "Date",
        "Campus Unit",
        "Section",
        "Teacher",
        "Observer",
        "Title",
        "Subject",
        "Class",
        "Lesson Title",
        "Percentage",
        "Rubric PDF",
      ],
      allObs.map((o) => [
        o.id,
        o.observedDate,
        o.reportingUnit,
        o.section,
        o.teacherName,
        o.observerName,
        o.observerTitle,
        o.subject,
        o.className,
        o.lessonTitle,
        o.percentage,
        o.rubricPdfUrl,
      ])
    );

    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "csv_exported",
      entityType: "observations",
      entityId: dateStamp,
      newValue: { rows: allObs.length },
    });

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="elm_observations_${dateStamp}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (type === "teachers") {
    if (auth.user.role !== "HOD" && !auth.perms.has("teachers")) {
      return NextResponse.json({ error: "Access denied to export teacher roster." }, { status: 403 });
    }

    const list = await db.select().from(teachers);
    const csv = buildCsv(
      ["ID", "Teacher Name", "Campus", "Section", "Status", "Date Joined", "Date Left"],
      list.map((t) => [
        t.id,
        t.name,
        t.campus,
        t.section,
        t.status,
        t.dateAdded,
        t.dateLeft,
      ])
    );

    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "csv_exported",
      entityType: "teachers",
      entityId: dateStamp,
      newValue: { rows: list.length },
    });

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="elm_teachers_${dateStamp}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (type === "actions") {
    if (
      auth.user.role !== "HOD" &&
      !auth.perms.has("reports") &&
      !auth.perms.has("tracker")
    ) {
      return NextResponse.json({ error: "Access denied to export action items." }, { status: 403 });
    }

    const canSeeSafeguarding =
      auth.user.role === "HOD" || auth.user.role === "Education Manager";
    const list = (await db.select().from(actionItems).orderBy(desc(actionItems.createdAt))).filter(
      (a) => canSeeSafeguarding || a.safeguarding !== "Yes"
    );

    const csv = buildCsv(
      [
        "ID",
        "Created",
        "Campus",
        "Category",
        "Owner",
        "Priority",
        "Status",
        "Escalated",
        "Issue",
        "Action Plan",
        "Closed On",
        "Closure Note",
      ],
      list.map((a) => [
        a.id,
        a.createdAt,
        a.campus,
        a.category,
        a.ownerName,
        a.priority,
        a.status,
        a.escalated,
        a.issueTitle || a.issue,
        a.actionPlan,
        a.closedOn,
        a.closureNote,
      ])
    );

    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "csv_exported",
      entityType: "action_items",
      entityId: dateStamp,
      newValue: { rows: list.length },
    });

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="elm_action_items_${dateStamp}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  return NextResponse.json(
    { error: "Specify export type: observations, teachers, or actions." },
    { status: 400 }
  );
}
