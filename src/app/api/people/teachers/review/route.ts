import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { observationDetails, observations, teachers } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { getAllSettings, saveSettingValue } from "@/lib/settings/store";
import {
  APP_B_SCHOOL_DATA,
  normalizeTeacherLookupKey,
  validateTwoPartTeacherName,
} from "@/lib/qa/app-b-rubrics";
import {
  campusMatchesScope,
  evaluateTeacherReviewStatus,
  todayNairobiIso,
} from "@/lib/qa/rules";

const ReviewActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add"),
    name: z.string().trim().min(2).max(120),
    campus: z.string().trim().min(1),
    section: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal("mark_left"),
    id: z.string().trim().optional().default(""),
    name: z.string().trim().min(1).max(120),
    campus: z.string().trim().min(1),
    section: z.string().trim().optional().default(""),
  }),
  z.object({
    action: z.literal("restore_active"),
    id: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal("rename"),
    id: z.string().trim().optional().default(""),
    oldName: z.string().trim().min(1).max(120),
    campus: z.string().trim().min(1),
    section: z.string().trim().optional().default(""),
    newName: z.string().trim().min(2).max(120),
  }),
  z.object({
    action: z.literal("confirm_review"),
    addedCount: z.coerce.number().int().min(0).max(500).optional().default(0),
    leftCount: z.coerce.number().int().min(0).max(500).optional().default(0),
  }),
]);

function exactNorm(v: string | null | undefined): string {
  return String(v || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function reviewKeyForUser(role: string, campusScope: string | null | undefined): string {
  if (role === "Principal / Headteacher") {
    const clean = String(campusScope || "").trim().toLowerCase();
    return clean ? `campus:${clean}` : "campus:unassigned";
  }
  return "global";
}

export async function GET() {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "teachers");
  if ("response" in auth) return auth.response;

  const isCampusLeader = auth.user.role === "Principal / Headteacher";
  const campusScope = String(auth.user.campusScope || "").trim();
  const readOnlyPreview = Boolean(auth.user.realRole && auth.user.realRole !== auth.user.role);

  const db = getDb(env.DB);
  const [{ values: settings }, allD1Teachers, allObs] = await Promise.all([
    getAllSettings(env.DB),
    db.select().from(teachers),
    db
      .select({
        teacherName: observations.teacherName,
        campus: observations.campus,
        section: observations.section,
        observedDate: observations.observedDate,
      })
      .from(observations),
  ]);

  const allowedCampuses = isCampusLeader
    ? settings.campuses.filter((c) =>
        campusMatchesScope(
          c.name,
          undefined,
          campusScope,
          settings.campuses,
          settings.new_hargeisa_units
        )
      )
    : settings.campuses;

  const reviewScopeKey = reviewKeyForUser(auth.user.role, campusScope);
  const reviewMap = settings.teacher_reviews || {};
  const lastRecord = reviewMap[reviewScopeKey] || null;
  const reviewStatus = evaluateTeacherReviewStatus(lastRecord?.reviewedAt, todayNairobiIso());

  // Track observation counts per teacher for visibility
  const obsCountByTeacher = new Map<string, { count: number; lastDate: string }>();
  for (const o of allObs) {
    const key = normalizeTeacherLookupKey(o.teacherName || "");
    if (!key) continue;
    const prev = obsCountByTeacher.get(key) || { count: 0, lastDate: "" };
    prev.count += 1;
    if (o.observedDate && o.observedDate > prev.lastDate) prev.lastDate = o.observedDate;
    obsCountByTeacher.set(key, prev);
  }

  // Track aliases & D1 records per campus+section
  const suppressedAliasesByPlace = new Map<string, Set<string>>();
  const d1KeyMap = new Map<string, typeof allD1Teachers[number]>();

  for (const t of allD1Teachers) {
    const c = String(t.campus || "").trim();
    const s = String(t.section || "").trim();
    const placeKey = `${c.toLowerCase()}|||${s.toLowerCase()}`;
    d1KeyMap.set(`${placeKey}|||${exactNorm(t.name)}`, t);

    let set = suppressedAliasesByPlace.get(placeKey);
    if (!set) {
      set = new Set<string>();
      suppressedAliasesByPlace.set(placeKey, set);
    }
    const hist = String(t.historyText || "");
    const re = /\[alias:\s*([^\]]+)\]/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(hist)) !== null) {
      const a = exactNorm(m[1]);
      if (a) set.add(a);
    }
  }

  interface UnifiedReviewTeacher {
    id: string;
    name: string;
    campus: string;
    section: string;
    status: "Active" | "Left";
    source: "D1" | "Legacy";
    needsTwoNameCleanup: boolean;
    twoNameHint: string | null;
    observationsCount: number;
    latestDate: string | null;
    dateAdded: string | null;
    dateLeft: string | null;
  }

  const unified: UnifiedReviewTeacher[] = [];
  const seenKeys = new Set<string>();

  const pushEntry = (item: UnifiedReviewTeacher) => {
    if (
      isCampusLeader &&
      !campusMatchesScope(
        item.campus,
        item.section,
        campusScope,
        settings.campuses,
        settings.new_hargeisa_units
      )
    ) {
      return;
    }
    const dedupe = `${item.campus.toLowerCase()}|||${item.section.toLowerCase()}|||${exactNorm(item.name)}`;
    if (seenKeys.has(dedupe)) return;
    seenKeys.add(dedupe);
    unified.push(item);
  };

  for (const t of allD1Teachers) {
    const campus = String(t.campus || "").trim() || "Campus not set";
    const section = String(t.section || "").trim() || "—";
    const name = String(t.name || "").replace(/\s+/g, " ").trim();
    if (!name) continue;
    const stats = obsCountByTeacher.get(normalizeTeacherLookupKey(name));
    const check = validateTwoPartTeacherName(name);
    pushEntry({
      id: t.id,
      name,
      campus,
      section,
      status: t.status === "Left" ? "Left" : "Active",
      source: "D1",
      needsTwoNameCleanup: !check.valid,
      twoNameHint: check.valid ? null : check.message || "Update to full two-part name",
      observationsCount: stats?.count ?? 0,
      latestDate: stats?.lastDate || null,
      dateAdded: t.dateAdded || null,
      dateLeft: t.dateLeft || null,
    });
  }

  for (const [campus, sections] of Object.entries(APP_B_SCHOOL_DATA)) {
    for (const [section, list] of Object.entries(sections)) {
      const placeKey = `${campus.toLowerCase()}|||${section.toLowerCase()}`;
      const suppressed = suppressedAliasesByPlace.get(placeKey);
      for (const rawName of list) {
        const clean = String(rawName || "").replace(/\s+/g, " ").trim();
        if (!clean) continue;
        if (suppressed?.has(exactNorm(clean))) continue;
        if (d1KeyMap.has(`${placeKey}|||${exactNorm(clean)}`)) continue;
        const stats = obsCountByTeacher.get(normalizeTeacherLookupKey(clean));
        const check = validateTwoPartTeacherName(clean);
        pushEntry({
          id: `legacy:${campus}:${section}:${clean}`,
          name: clean,
          campus,
          section,
          status: "Active",
          source: "Legacy",
          needsTwoNameCleanup: !check.valid,
          twoNameHint: check.valid ? null : check.message || "Update to full two-part name",
          observationsCount: stats?.count ?? 0,
          latestDate: stats?.lastDate || null,
          dateAdded: null,
          dateLeft: null,
        });
      }
    }
  }

  unified.sort(
    (a, b) =>
      Number(a.status === "Left") - Number(b.status === "Left") ||
      Number(b.needsTwoNameCleanup) - Number(a.needsTwoNameCleanup) ||
      a.campus.localeCompare(b.campus) ||
      a.section.localeCompare(b.section) ||
      a.name.localeCompare(b.name)
  );

  const canReviewMutate =
    !readOnlyPreview &&
    ((isCampusLeader && Boolean(campusScope)) ||
      auth.user.role === "HOD" ||
      auth.perms.has("teachers.edit"));

  return NextResponse.json({
    isCampusLeader,
    campusScope,
    reviewScopeKey,
    readOnlyPreview,
    canReviewMutate,
    reviewStatus,
    lastReviewedBy: lastRecord?.reviewedBy || null,
    allowedCampuses,
    sections: settings.sections,
    teachers: unified,
  });
}

export async function POST(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "teachers");
  if ("response" in auth) return auth.response;

  if (auth.user.realRole && auth.user.realRole !== auth.user.role) {
    return NextResponse.json(
      { error: "Read-Only Preview mode cannot modify the teacher roster." },
      { status: 403 }
    );
  }

  const isCampusLeader = auth.user.role === "Principal / Headteacher";
  const campusScope = String(auth.user.campusScope || "").trim();
  const canEdit =
    (isCampusLeader && Boolean(campusScope)) ||
    auth.user.role === "HOD" ||
    auth.perms.has("teachers.edit");

  if (!canEdit) {
    return NextResponse.json(
      { error: "Your account cannot modify the teacher roster (campus scope required)." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = ReviewActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid teacher review request." },
      { status: 400 }
    );
  }

  const db = getDb(env.DB);
  const { values: settings } = await getAllSettings(env.DB);
  const nowIso = new Date().toISOString();
  const today = todayNairobiIso();
  const input = parsed.data;

  const ensureCampusAllowed = (campus: string, section?: string) => {
    if (!isCampusLeader) return true;
    return campusMatchesScope(
      campus,
      section,
      campusScope,
      settings.campuses,
      settings.new_hargeisa_units
    );
  };

  if (input.action === "add") {
    if (!ensureCampusAllowed(input.campus, input.section)) {
      return NextResponse.json(
        { error: `You can only add teachers inside your assigned campus (${campusScope}).` },
        { status: 403 }
      );
    }

    const nameCheck = validateTwoPartTeacherName(input.name);
    if (!nameCheck.valid) {
      return NextResponse.json(
        { error: nameCheck.message || "Please enter the teacher's full two-part name." },
        { status: 400 }
      );
    }

    const cleanName = nameCheck.cleanedFullName;
    const norm = cleanName.toLowerCase();
    const existing = await db
      .select()
      .from(teachers)
      .where(and(eq(teachers.normalizedName, norm), eq(teachers.campus, input.campus)))
      .limit(1);

    if (existing[0]) {
      if (existing[0].status === "Active") {
        return NextResponse.json(
          { error: `${cleanName} is already on the active roster at ${input.campus}.` },
          { status: 409 }
        );
      }
      await db
        .update(teachers)
        .set({
          name: cleanName,
          section: input.section,
          status: "Active",
          dateLeft: null,
          lastUpdated: nowIso,
          updatedBy: auth.user.email,
          historyText: `${existing[0].historyText ? `${existing[0].historyText}\n` : ""}Re-activated by ${auth.user.name} on ${today}`,
        })
        .where(eq(teachers.id, existing[0].id));
      await recordAudit(env.DB, {
        actorUserId: auth.user.id,
        actorEmail: auth.user.email,
        action: "teacher_restored",
        entityType: "teacher",
        entityId: existing[0].id,
        newValue: { name: cleanName, campus: input.campus, section: input.section },
      });
      return NextResponse.json({ ok: true, message: `Restored ${cleanName} to Active.` });
    }

    const id = crypto.randomUUID();
    await db.insert(teachers).values({
      id,
      name: cleanName,
      normalizedName: norm,
      campus: input.campus,
      section: input.section,
      status: "Active",
      dateAdded: today,
      lastUpdated: nowIso,
      updatedBy: auth.user.email,
      historyText: `Added via teacher review by ${auth.user.name} on ${today}`,
      rowHash: `app:${id}:${nowIso}`,
      sourceSheet: "App",
      importedAt: nowIso,
    });
    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "teacher_added",
      entityType: "teacher",
      entityId: id,
      newValue: { name: cleanName, campus: input.campus, section: input.section },
    });
    return NextResponse.json({ ok: true, message: `Added ${cleanName} to ${input.campus}.` });
  }

  if (input.action === "mark_left") {
    if (!ensureCampusAllowed(input.campus, input.section)) {
      return NextResponse.json(
        { error: `You can only update teachers inside your assigned campus (${campusScope}).` },
        { status: 403 }
      );
    }

    const norm = exactNorm(input.name);
    let existing =
      input.id && !input.id.startsWith("legacy:")
        ? (await db.select().from(teachers).where(eq(teachers.id, input.id)).limit(1))[0]
        : undefined;
    if (!existing) {
      existing = (
        await db
          .select()
          .from(teachers)
          .where(and(eq(teachers.normalizedName, norm), eq(teachers.campus, input.campus)))
          .limit(1)
      )[0];
    }

    if (existing) {
      await db
        .update(teachers)
        .set({
          status: "Left",
          dateLeft: today,
          lastUpdated: nowIso,
          updatedBy: auth.user.email,
          historyText: `${existing.historyText ? `${existing.historyText}\n` : ""}Marked Left by ${auth.user.name} on ${today}`,
        })
        .where(eq(teachers.id, existing.id));
      await recordAudit(env.DB, {
        actorUserId: auth.user.id,
        actorEmail: auth.user.email,
        action: "teacher_marked_left",
        entityType: "teacher",
        entityId: existing.id,
        oldValue: { name: existing.name, campus: existing.campus, status: existing.status },
        newValue: { status: "Left", dateLeft: today },
      });
    } else {
      const id = crypto.randomUUID();
      await db.insert(teachers).values({
        id,
        name: input.name,
        normalizedName: norm,
        campus: input.campus,
        section: input.section || null,
        status: "Left",
        dateAdded: null,
        dateLeft: today,
        lastUpdated: nowIso,
        updatedBy: auth.user.email,
        historyText: `Marked Left via teacher review by ${auth.user.name} on ${today}`,
        rowHash: `app-left:${id}:${nowIso}`,
        sourceSheet: "App_B_Legacy",
        importedAt: nowIso,
      });
      await recordAudit(env.DB, {
        actorUserId: auth.user.id,
        actorEmail: auth.user.email,
        action: "teacher_marked_left",
        entityType: "teacher",
        entityId: id,
        newValue: { name: input.name, campus: input.campus, section: input.section, status: "Left" },
      });
    }

    return NextResponse.json({
      ok: true,
      message: `${input.name} marked as Left (past observations remain preserved in history).`,
    });
  }

  if (input.action === "restore_active") {
    const rows = await db.select().from(teachers).where(eq(teachers.id, input.id)).limit(1);
    const target = rows[0];
    if (!target) {
      return NextResponse.json({ error: "Teacher record not found." }, { status: 404 });
    }
    if (!ensureCampusAllowed(target.campus || "", target.section || undefined)) {
      return NextResponse.json(
        { error: `You can only restore teachers inside your assigned campus (${campusScope}).` },
        { status: 403 }
      );
    }
    await db
      .update(teachers)
      .set({
        status: "Active",
        dateLeft: null,
        lastUpdated: nowIso,
        updatedBy: auth.user.email,
        historyText: `${target.historyText ? `${target.historyText}\n` : ""}Restored Active by ${auth.user.name} on ${today}`,
      })
      .where(eq(teachers.id, target.id));
    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "teacher_restored",
      entityType: "teacher",
      entityId: target.id,
      newValue: { name: target.name, campus: target.campus, status: "Active" },
    });
    return NextResponse.json({ ok: true, message: `${target.name} restored to Active.` });
  }

  if (input.action === "rename") {
    if (!ensureCampusAllowed(input.campus, input.section)) {
      return NextResponse.json(
        { error: `You can only rename teachers inside your assigned campus (${campusScope}).` },
        { status: 403 }
      );
    }
    const nameCheck = validateTwoPartTeacherName(input.newName);
    if (!nameCheck.valid) {
      return NextResponse.json(
        { error: nameCheck.message || "Please enter at least first and second name." },
        { status: 400 }
      );
    }
    const cleanNew = nameCheck.cleanedFullName;
    const normOld = exactNorm(input.oldName);
    const normNew = cleanNew.toLowerCase();

    let existing =
      input.id && !input.id.startsWith("legacy:")
        ? (await db.select().from(teachers).where(eq(teachers.id, input.id)).limit(1))[0]
        : undefined;
    if (!existing) {
      existing = (
        await db
          .select()
          .from(teachers)
          .where(and(eq(teachers.normalizedName, normOld), eq(teachers.campus, input.campus)))
          .limit(1)
      )[0];
    }

    if (existing) {
      await db
        .update(teachers)
        .set({
          name: cleanNew,
          normalizedName: normNew,
          lastUpdated: nowIso,
          updatedBy: auth.user.email,
          historyText: `${existing.historyText ? `${existing.historyText}\n` : ""}[alias: ${input.oldName}] Renamed from "${input.oldName}" by ${auth.user.name} on ${today}`,
        })
        .where(eq(teachers.id, existing.id));
    } else {
      const id = crypto.randomUUID();
      await db.insert(teachers).values({
        id,
        name: cleanNew,
        normalizedName: normNew,
        campus: input.campus,
        section: input.section || null,
        status: "Active",
        dateAdded: today,
        lastUpdated: nowIso,
        updatedBy: auth.user.email,
        historyText: `[alias: ${input.oldName}] Cleaned from "${input.oldName}" by ${auth.user.name} on ${today}`,
        rowHash: `app-rename:${id}:${nowIso}`,
        sourceSheet: "App",
        importedAt: nowIso,
      });
    }

    if (normOld !== normNew) {
      await db
        .update(observations)
        .set({ teacherName: cleanNew })
        .where(eq(observations.teacherName, input.oldName));
      await db
        .update(observationDetails)
        .set({ teacherName: cleanNew })
        .where(eq(observationDetails.teacherName, input.oldName));
    }

    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "teacher_renamed",
      entityType: "teacher",
      entityId: existing?.id || cleanNew,
      oldValue: { name: input.oldName, campus: input.campus },
      newValue: { name: cleanNew, campus: input.campus },
    });

    return NextResponse.json({
      ok: true,
      message: `Updated "${input.oldName}" to "${cleanNew}".`,
    });
  }

  // confirm_review
  const reviewScopeKey = reviewKeyForUser(auth.user.role, campusScope);
  const currentMap = { ...(settings.teacher_reviews || {}) };
  currentMap[reviewScopeKey] = {
    reviewedAt: nowIso,
    reviewedBy: auth.user.name,
    reviewedByEmail: auth.user.email,
    campus: campusScope || "All campuses",
    addedCount: input.addedCount,
    leftCount: input.leftCount,
  };
  await saveSettingValue(env.DB, "teacher_reviews", currentMap, {
    id: auth.user.id,
    email: auth.user.email,
  });

  await recordAudit(env.DB, {
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "teacher_review_confirmed",
    entityType: "teacher_review",
    entityId: reviewScopeKey,
    newValue: currentMap[reviewScopeKey],
  });

  const nextStatus = evaluateTeacherReviewStatus(nowIso, today);
  return NextResponse.json({
    ok: true,
    reviewStatus: nextStatus,
    message: `Teacher roster confirmed. Next scheduled review is ${nextStatus.nextDueDateIso}.`,
  });
}
