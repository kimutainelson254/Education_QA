import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { observationDetails, observations, teachers, users } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { isSchoolLeaderRole } from "@/lib/settings/defaults";
import { getAllSettings, saveSettingValue } from "@/lib/settings/store";
import { validateTwoPartTeacherName } from "@/lib/qa/app-b-rubrics";
import {
  campusMatchesScope,
  evaluateTeacherReviewStatus,
  TEACHING_TRACKS,
  todayNairobiIso,
} from "@/lib/qa/rules";
import { buildUnifiedTeacherRoster } from "@/lib/qa/teacher-tracks";

const TrackEnum = z.enum(TEACHING_TRACKS);

const ReviewActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add"),
    name: z.string().trim().min(2).max(120),
    campus: z.string().trim().min(1),
    section: z.string().trim().min(1),
    track: TrackEnum.optional().default("English"),
  }),
  z.object({
    action: z.literal("set_track"),
    id: z.string().trim().optional().default(""),
    name: z.string().trim().min(1).max(120),
    campus: z.string().trim().min(1),
    section: z.string().trim().optional().default(""),
    track: TrackEnum,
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
  if (isSchoolLeaderRole(role)) {
    const clean = String(campusScope || "").trim().toLowerCase();
    return clean ? `campus:${clean}` : "campus:unassigned";
  }
  return "global";
}

export async function GET() {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "teachers");
  if ("response" in auth) return auth.response;

  const isCampusLeader = isSchoolLeaderRole(auth.user.role);
  const campusScope = String(auth.user.campusScope || "").trim();
  const readOnlyPreview = Boolean(auth.user.realRole && auth.user.realRole !== auth.user.role);

  const db = getDb(env.DB);
  const [{ values: settings }, allD1Teachers, allObs, allUsers] = await Promise.all([
    getAllSettings(env.DB),
    db.select().from(teachers),
    db
      .select({
        teacherName: observations.teacherName,
        subject: observations.subject,
        lessonTitle: observations.lessonTitle,
        observerName: observations.observerName,
        observerTitle: observations.observerTitle,
        observedDate: observations.observedDate,
      })
      .from(observations),
    db
      .select({
        name: users.name,
        section: users.section,
        role: users.role,
      })
      .from(users),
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

  const allUnified = buildUnifiedTeacherRoster({
    d1Teachers: allD1Teachers,
    allObservations: allObs,
    usersList: allUsers,
  });

  const scopedUnified = isCampusLeader
    ? allUnified.filter((row) =>
        campusMatchesScope(
          row.campus,
          row.section,
          campusScope,
          settings.campuses,
          settings.new_hargeisa_units
        )
      )
    : allUnified;

  scopedUnified.sort((a, b) => {
    const aLeft = a.status === "Left" ? 1 : 0;
    const bLeft = b.status === "Left" ? 1 : 0;
    if (aLeft !== bLeft) return aLeft - bLeft;
    const aUnassigned = a.status === "Active" && !a.track ? 0 : 1;
    const bUnassigned = b.status === "Active" && !b.track ? 0 : 1;
    if (aUnassigned !== bUnassigned) return aUnassigned - bUnassigned;
    if (a.needsTwoNameCleanup !== b.needsTwoNameCleanup) {
      return Number(b.needsTwoNameCleanup) - Number(a.needsTwoNameCleanup);
    }
    return (
      a.campus.localeCompare(b.campus) ||
      a.section.localeCompare(b.section) ||
      a.name.localeCompare(b.name)
    );
  });

  const activeRows = scopedUnified.filter((r) => r.status === "Active");
  const trackSummary = {
    english: activeRows.filter((r) => r.track === "English").length,
    arabic: activeRows.filter((r) => r.track === "Arabic").length,
    somali: activeRows.filter((r) => r.track === "Somali").length,
    unassigned: activeRows.filter((r) => !r.track).length,
  };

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
    trackSummary,
    lastReviewedBy: lastRecord?.reviewedBy || null,
    allowedCampuses,
    sections: settings.sections,
    teachers: scopedUnified,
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

  const isCampusLeader = isSchoolLeaderRole(auth.user.role);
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
          medium: input.track,
          status: "Active",
          dateLeft: null,
          lastUpdated: nowIso,
          updatedBy: auth.user.email,
          historyText: `${existing[0].historyText ? `${existing[0].historyText}\n` : ""}Re-activated (${input.track}) by ${auth.user.name} on ${today}`,
        })
        .where(eq(teachers.id, existing[0].id));
      await recordAudit(env.DB, {
        actorUserId: auth.user.id,
        actorEmail: auth.user.email,
        action: "teacher_restored",
        entityType: "teacher",
        entityId: existing[0].id,
        newValue: { name: cleanName, campus: input.campus, section: input.section, track: input.track },
      });
      return NextResponse.json({ ok: true, message: `Restored ${cleanName} (${input.track}).` });
    }

    const id = crypto.randomUUID();
    await db.insert(teachers).values({
      id,
      name: cleanName,
      normalizedName: norm,
      campus: input.campus,
      section: input.section,
      medium: input.track,
      status: "Active",
      dateAdded: today,
      lastUpdated: nowIso,
      updatedBy: auth.user.email,
      historyText: `Added (${input.track}) via teacher review by ${auth.user.name} on ${today}`,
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
      newValue: { name: cleanName, campus: input.campus, section: input.section, track: input.track },
    });
    return NextResponse.json({
      ok: true,
      message: `Added ${cleanName} to ${input.campus} (${input.track}).`,
    });
  }

  if (input.action === "set_track") {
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
          medium: input.track,
          lastUpdated: nowIso,
          updatedBy: auth.user.email,
          historyText: `${existing.historyText ? `${existing.historyText}\n` : ""}Placed in ${input.track} track by ${auth.user.name} on ${today}`,
        })
        .where(eq(teachers.id, existing.id));
      await recordAudit(env.DB, {
        actorUserId: auth.user.id,
        actorEmail: auth.user.email,
        action: "teacher_track_updated",
        entityType: "teacher",
        entityId: existing.id,
        oldValue: { track: existing.medium || null },
        newValue: { name: existing.name, campus: existing.campus, track: input.track },
      });
    } else {
      const id = crypto.randomUUID();
      await db.insert(teachers).values({
        id,
        name: input.name,
        normalizedName: norm,
        campus: input.campus,
        section: input.section || null,
        medium: input.track,
        status: "Active",
        dateAdded: null,
        dateLeft: null,
        lastUpdated: nowIso,
        updatedBy: auth.user.email,
        historyText: `Placed in ${input.track} track via teacher review by ${auth.user.name} on ${today}`,
        rowHash: `app-track:${id}:${nowIso}`,
        sourceSheet: "App_B_Legacy",
        importedAt: nowIso,
      });
      await recordAudit(env.DB, {
        actorUserId: auth.user.id,
        actorEmail: auth.user.email,
        action: "teacher_track_updated",
        entityType: "teacher",
        entityId: id,
        newValue: { name: input.name, campus: input.campus, section: input.section, track: input.track },
      });
    }

    return NextResponse.json({
      ok: true,
      message: `Placed ${input.name} in ${input.track === "English" ? "English Medium" : input.track}.`,
    });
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
        medium: null,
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
        medium: null,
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
