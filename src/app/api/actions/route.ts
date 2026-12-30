import { NextRequest, NextResponse } from "next/server";
import { desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { actionItems, users } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { getAllSettings } from "@/lib/settings/store";
import { computeActionOverdue, countWords, todayNairobiIso } from "@/lib/qa/rules";

const CloseSingleSchema = z.object({
  action: z.literal("close"),
  id: z.string().trim().min(1),
  closureNote: z.string().trim(),
});

const BulkCloseSchema = z.object({
  action: z.enum(["close_selected", "close_overdue", "close_open", "close_all"]),
  ids: z.array(z.string().trim().min(1)).optional().default([]),
  closureNote: z.string().trim(),
});

const ReassignSchema = z.object({
  action: z.literal("reassign"),
  id: z.string().trim().min(1),
  ownerName: z.string().trim().min(2, "Choose an owner name."),
});

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  const sp = request.nextUrl.searchParams;
  const filter = (sp.get("filter") || "").trim().toLowerCase();
  const q = (sp.get("q") || "").trim().toLowerCase();
  const page = Math.max(1, Number(sp.get("page") || "1") || 1);
  const limitParam = Number(sp.get("limit") || "0");
  const limit = limitParam > 0 ? Math.min(200, Math.max(10, limitParam)) : 0;

  const canView =
    auth.perms.has("reports") || auth.perms.has("tracker") || auth.user.role === "HOD";
  if (!canView) {
    return NextResponse.json(
      { error: "Your role does not include Action Items." },
      { status: 403 }
    );
  }

  const db = getDb(env.DB);
  const [{ values: settings }, rows, teamRows] = await Promise.all([
    getAllSettings(env.DB),
    db
      .select({
        id: actionItems.id,
        createdAt: actionItems.createdAt,
        officerName: actionItems.officerName,
        category: actionItems.category,
        campus: actionItems.campus,
        issueTitle: actionItems.issueTitle,
        issue: actionItems.issue,
        actionPlan: actionItems.actionPlan,
        status: actionItems.status,
        closedOn: actionItems.closedOn,
        dueDate: actionItems.dueDate,
        ownerName: actionItems.ownerName,
        priority: actionItems.priority,
        closureNote: actionItems.closureNote,
        escalated: actionItems.escalated,
        safeguarding: actionItems.safeguarding,
      })
      .from(actionItems)
      .orderBy(desc(actionItems.createdAt)),
    db
      .select({ name: users.name, role: users.role, status: users.status })
      .from(users)
      .where(eq(users.status, "Active")),
  ]);

  const today = todayNairobiIso();
  const canSafeguarding =
    auth.user.role === "HOD" || auth.user.role === "Education Manager";

  const enriched = rows
    .filter((r) => (r.safeguarding === "Yes" ? canSafeguarding : true))
    .map((r) => {
      const meta = computeActionOverdue(
        {
          status: r.status,
          createdAt: r.createdAt,
          closedOn: r.closedOn,
          dueDate: r.dueDate,
        },
        today,
        settings.thresholds.actionOverdueDays
      );
      return {
        ...r,
        isSafeguarding: r.safeguarding === "Yes",
        ageDays: meta.ageDays,
        overdue: meta.overdue,
        escalated: r.escalated === "Yes" || meta.overdue,
      };
    });

  const filteredEnriched = enriched.filter((it) => {
    const st = it.status || "Open";
    if (filter === "open" && st === "Closed") return false;
    if (filter === "overdue" && !(st !== "Closed" && it.overdue)) return false;
    if (filter === "closed" && st !== "Closed") return false;
    if (
      q &&
      !(it.issueTitle || "").toLowerCase().includes(q) &&
      !(it.issue || "").toLowerCase().includes(q) &&
      !(it.campus || "").toLowerCase().includes(q) &&
      !(it.ownerName || "").toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const total = filteredEnriched.length;
  const pagedItems =
    limit > 0 ? filteredEnriched.slice((page - 1) * limit, page * limit) : filteredEnriched;
  const totalPages = limit > 0 ? Math.max(1, Math.ceil(total / limit)) : 1;

  return NextResponse.json({
    items: pagedItems,
    owners: teamRows.map((t) => t.name),
    canReassign: auth.user.role === "HOD",
    total,
    page,
    totalPages,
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

  const act = (body as { action?: string })?.action;
  const db = getDb(env.DB);
  const today = todayNairobiIso();
  const nowIso = new Date().toISOString();
  const isHod = auth.user.role === "HOD";

  if (act === "reassign") {
    if (!isHod) {
      return NextResponse.json(
        { error: "Only the Head of QA can reassign action items." },
        { status: 403 }
      );
    }
    const parsed = ReassignSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid owner." }, { status: 400 });
    }
    const existing = await db
      .select()
      .from(actionItems)
      .where(eq(actionItems.id, parsed.data.id))
      .limit(1);
    if (!existing[0]) {
      return NextResponse.json({ error: "Action item not found." }, { status: 404 });
    }
    await db
      .update(actionItems)
      .set({ ownerName: parsed.data.ownerName, lastUpdated: nowIso })
      .where(eq(actionItems.id, parsed.data.id));

    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "action_reassigned",
      entityType: "action_item",
      entityId: parsed.data.id,
      oldValue: { ownerName: existing[0].ownerName },
      newValue: { ownerName: parsed.data.ownerName },
    });
    return NextResponse.json({ ok: true, message: `Reassigned to ${parsed.data.ownerName}.` });
  }

  if (act === "close") {
    const parsed = CloseSingleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid closure request." }, { status: 400 });
    }
    if (countWords(parsed.data.closureNote) < 10) {
      return NextResponse.json(
        {
          error:
            "You can't close this action yet: add a closure note of at least 10 words describing what action was taken.",
        },
        { status: 400 }
      );
    }

    const rows = await db
      .select()
      .from(actionItems)
      .where(eq(actionItems.id, parsed.data.id))
      .limit(1);
    const target = rows[0];
    if (!target) {
      return NextResponse.json({ error: "Action item not found." }, { status: 404 });
    }
    if (
      !isHod &&
      (target.officerEmail || "").trim().toLowerCase() !== auth.user.email.toLowerCase() &&
      (target.ownerName || "").trim().toLowerCase() !== auth.user.name.trim().toLowerCase()
    ) {
      return NextResponse.json(
        { error: "You can only close your own action items. Ask the Head of QA to close another officer's item." },
        { status: 403 }
      );
    }

    await db
      .update(actionItems)
      .set({
        status: "Closed",
        closedOn: today,
        lastUpdated: nowIso,
        closureNote: parsed.data.closureNote,
      })
      .where(eq(actionItems.id, target.id));

    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "action_closed",
      entityType: "action_item",
      entityId: target.id,
      oldValue: { status: target.status },
      newValue: { status: "Closed", closedOn: today },
    });

    return NextResponse.json({ ok: true, message: "Action item marked Closed." });
  }

  const bulkParsed = BulkCloseSchema.safeParse(body);
  if (!bulkParsed.success) {
    return NextResponse.json({ error: "Unsupported action update." }, { status: 400 });
  }

  if (countWords(bulkParsed.data.closureNote) < 10) {
    return NextResponse.json(
      {
        error:
          "You can't bulk-close actions yet: add a closure note of at least 10 words before closing multiple items.",
      },
      { status: 400 }
    );
  }

  const [{ values: settings }, allRows] = await Promise.all([
    getAllSettings(env.DB),
    db.select().from(actionItems),
  ]);

  const myEmail = auth.user.email.toLowerCase();
  const myName = auth.user.name.trim().toLowerCase();
  const idSet = new Set(bulkParsed.data.ids);

  const eligible = allRows.filter((r) => {
    if ((r.status || "Open") === "Closed") return false;
    const isMine =
      isHod ||
      (r.officerEmail || "").trim().toLowerCase() === myEmail ||
      (r.ownerName || "").trim().toLowerCase() === myName;
    if (!isMine) return false;

    if (bulkParsed.data.action === "close_selected") return idSet.has(r.id);
    const meta = computeActionOverdue(
      { status: r.status, createdAt: r.createdAt, closedOn: r.closedOn, dueDate: r.dueDate },
      today,
      settings.thresholds.actionOverdueDays
    );
    if (bulkParsed.data.action === "close_overdue") return meta.overdue;
    return true; // close_open | close_all
  });

  if (eligible.length === 0) {
    return NextResponse.json(
      { error: "No matching open action items were eligible to close." },
      { status: 400 }
    );
  }

  const idsToUpdate = eligible.map((e) => e.id);
  for (let i = 0; i < idsToUpdate.length; i += 40) {
    const slice = idsToUpdate.slice(i, i + 40);
    await db
      .update(actionItems)
      .set({
        status: "Closed",
        closedOn: today,
        lastUpdated: nowIso,
        closureNote: bulkParsed.data.closureNote,
      })
      .where(inArray(actionItems.id, slice));
  }

  await recordAudit(env.DB, {
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "actions_bulk_closed",
    entityType: "action_item",
    entityId: bulkParsed.data.action,
    newValue: { closedCount: idsToUpdate.length, closedOn: today },
  });

  return NextResponse.json({
    ok: true,
    closedCount: idsToUpdate.length,
    message: `Closed ${idsToUpdate.length} action item(s).`,
  });
}
