import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { users, observationDetails, observations, teachers } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { isSchoolLeaderRole } from "@/lib/settings/defaults";
import { getAllSettings } from "@/lib/settings/store";
import {
  campusMatchesScope,
  computeWatchList,
  normalizeTeachingTrack,
  reportingUnit,
  resolveObservedTeacherTrack,
  TEACHING_TRACKS,
  teachingTrackLabel,
  todayNairobiIso,
} from "@/lib/qa/rules";
import { buildAcademicTermCatalog, resolveTermSelection } from "@/lib/qa/terms";

const TeacherActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add"),
    name: z.string().trim().min(2).max(120),
    campus: z.string().trim().min(1),
    section: z.string().trim().min(1),
    track: z.enum(TEACHING_TRACKS).optional(),
  }),
  z.object({
    action: z.literal("set_track"),
    id: z.string().trim().min(1),
    track: z.enum(TEACHING_TRACKS),
  }),
  z.object({
    action: z.literal("transfer"),
    id: z.string().trim().min(1),
    campus: z.string().trim().min(1),
    section: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal("rename"),
    id: z.string().trim().min(1),
    name: z.string().trim().min(2).max(120),
  }),
  z.object({
    action: z.literal("set_status"),
    id: z.string().trim().min(1),
    status: z.enum(["Active", "Left"]),
  }),
  z.object({
    action: z.literal("merge"),
    primaryId: z.string().trim().min(1),
    duplicateId: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal("auto_assign_campuses"),
  }),
]);

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "teachers");
  if ("response" in auth) return auth.response;

  const sp = request.nextUrl.searchParams;
  const q = (sp.get("q") || "").trim().toLowerCase();
  const campus = (sp.get("campus") || "").trim();
  const status = (sp.get("status") || "").trim();
  const requestedTerm = (sp.get("term") || "").trim();
  const page = Math.max(1, Number(sp.get("page") || "1") || 1);
  const limitParam = Number(sp.get("limit") || "0");
  const limit = limitParam > 0 ? Math.min(200, Math.max(10, limitParam)) : 0;

  const db = getDb(env.DB);
  const [{ values: settings }, roster, allObs, allUsers] = await Promise.all([
    getAllSettings(env.DB),
    db
      .select({
        id: teachers.id,
        name: teachers.name,
        normalizedName: teachers.normalizedName,
        campus: teachers.campus,
        section: teachers.section,
        medium: teachers.medium,
        status: teachers.status,
      })
      .from(teachers),
    db
      .select({
        teacherName: observations.teacherName,
        observedDate: observations.observedDate,
        percentage: observations.percentage,
        campus: observations.campus,
        section: observations.section,
        subject: observations.subject,
        lessonTitle: observations.lessonTitle,
        observerName: observations.observerName,
        observerTitle: observations.observerTitle,
      })
      .from(observations),
    db.select({ name: users.name, section: users.section, role: users.role }).from(users),
  ]);

  const observerSectionByName = new Map<string, string>();
  for (const u of allUsers) {
    const nm = u.name.trim().toLowerCase();
    const trk = normalizeTeachingTrack(u.section);
    if (nm && trk) observerSectionByName.set(nm, trk);
    else if (nm && isSchoolLeaderRole(u.role)) observerSectionByName.set(nm, "English");
  }

  const obsByTeacherKey = new Map<string, typeof allObs>();
  for (const o of allObs) {
    const k = (o.teacherName || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (!k) continue;
    const arr = obsByTeacherKey.get(k);
    if (arr) arr.push(o);
    else obsByTeacherKey.set(k, [o]);
  }

  const today = todayNairobiIso();
  const termCatalog = buildAcademicTermCatalog(settings.academic_calendar, today);
  const resolvedTerm = resolveTermSelection(termCatalog, requestedTerm || "current");
  const termObs = resolvedTerm.from
    ? allObs.filter(
        (o) =>
          Boolean(o.observedDate) &&
          o.observedDate! >= resolvedTerm.from! &&
          (!resolvedTerm.to || o.observedDate! <= resolvedTerm.to)
      )
    : allObs;

  const watchRows = computeWatchList(
    termObs
      .filter((o) => o.teacherName && o.observedDate && typeof o.percentage === "number")
      .map((o) => ({
        teacherName: o.teacherName!,
        observedDate: o.observedDate!,
        percentage: Number(o.percentage!),
        campus: reportingUnit(o.campus, o.section, settings.campuses, settings.new_hargeisa_units),
        section: o.section,
      })),
    settings.thresholds.watchScoreMax
  );
  const watchMap = new Map(watchRows.map((w) => [w.teacherName.trim().toLowerCase(), w]));

  const isCampusLeader = isSchoolLeaderRole(auth.user.role);
  const campusScope = String(auth.user.campusScope || "").trim();

  const rows = roster
    .filter((t) =>
      isCampusLeader
        ? campusScope
          ? campusMatchesScope(
              t.campus,
              t.section,
              campusScope,
              settings.campuses,
              settings.new_hargeisa_units
            )
          : false
        : true
    )
    .map((t) => {
      const stat = watchMap.get((t.normalizedName || t.name).trim().toLowerCase());
      const obsList = obsByTeacherKey.get((t.normalizedName || t.name).trim().toLowerCase()) || [];
      const explicitTrack = normalizeTeachingTrack(t.medium);
      const { track: inferredTrack, subjectsSample } = resolveObservedTeacherTrack(
        obsList,
        observerSectionByName
      );
      const track = explicitTrack ?? inferredTrack;
      const trackSource = explicitTrack ? "Manual" : inferredTrack ? "Auto" : "Unassigned";
      return {
        ...t,
        track,
        trackLabel: teachingTrackLabel(track),
        trackSource,
        observedSubjectsSummary: subjectsSample.join(", "),
        observationsCount: stat?.observationsCount ?? 0,
        averagePct: stat?.averagePct ?? null,
        latestDate: stat?.latestDate ?? null,
        onWatchList: stat?.onWatchList ?? false,
      };
    })
    .sort((a, b) => Number(b.onWatchList) - Number(a.onWatchList) || a.name.localeCompare(b.name));

  const filteredRows = rows.filter((t) => {
    if (status === "Active" && t.status !== "Active") return false;
    if (status === "Left" && t.status === "Active") return false;
    if (status === "Watch" && !t.onWatchList) return false;
    if (campus && t.campus !== campus) return false;
    if (q && !t.name.toLowerCase().includes(q) && !(t.campus || "").toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  const total = filteredRows.length;
  const pagedRows = limit > 0 ? filteredRows.slice((page - 1) * limit, page * limit) : filteredRows;
  const totalPages = limit > 0 ? Math.max(1, Math.ceil(total / limit)) : 1;

  const visibleCampuses = isCampusLeader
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

  return NextResponse.json({
    canEdit: auth.perms.has("teachers.edit") || auth.user.role === "HOD",
    campuses: visibleCampuses,
    sections: settings.sections,
    teachers: pagedRows,
    total,
    page,
    totalPages,
    term: {
      selectedId: resolvedTerm.selectedId,
      defaultTermId: termCatalog.defaultTermId,
      label: resolvedTerm.label,
      options: termCatalog.options,
    },
  });
}

export async function PATCH(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "teachers.edit");
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = TeacherActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid teacher update." },
      { status: 400 }
    );
  }

  const db = getDb(env.DB);
  const nowIso = new Date().toISOString();
  const today = todayNairobiIso();
  const input = parsed.data;

  if (input.action === "add") {
    const normalizedName = input.name.toLowerCase().replace(/\s+/g, " ");
    const id = crypto.randomUUID();
    await db.insert(teachers).values({
      id,
      name: input.name,
      normalizedName,
      campus: input.campus,
      section: input.section,
      medium: input.track || null,
      status: "Active",
      dateAdded: today,
      lastUpdated: nowIso,
      updatedBy: auth.user.email,
      historyText: `Added by ${auth.user.name} on ${today}`,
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
      newValue: { name: input.name, campus: input.campus, section: input.section },
    });
    return NextResponse.json({ ok: true, message: `Added ${input.name}.` });
  }

  if (input.action === "auto_assign_campuses") {
    const [roster, allObs, { values: settings }] = await Promise.all([
      db.select().from(teachers),
      db.select().from(observations),
      getAllSettings(env.DB),
    ]);

    const hints = new Map<string, { campus: string; section: string }>();
    for (const o of allObs) {
      if (!o.teacherName || !o.campus) continue;
      const key = o.teacherName.trim().toLowerCase().replace(/\s+/g, " ");
      hints.set(key, {
        campus: reportingUnit(o.campus, o.section, settings.campuses, settings.new_hargeisa_units),
        section: o.section || "",
      });
    }

    let updatedCount = 0;
    for (const t of roster) {
      if (t.campus && t.campus !== "Campus not set") continue;
      const hint = hints.get((t.normalizedName || t.name).trim().toLowerCase());
      if (hint) {
        await db
          .update(teachers)
          .set({
            campus: hint.campus,
            section: t.section || hint.section || null,
            lastUpdated: nowIso,
            updatedBy: auth.user.email,
          })
          .where(eq(teachers.id, t.id));
        updatedCount++;
      }
    }
    return NextResponse.json({
      ok: true,
      message: `Auto-assigned campuses for ${updatedCount} teacher(s) from observations.`,
    });
  }

  if (input.action === "merge") {
    if (input.primaryId === input.duplicateId) {
      return NextResponse.json({ error: "Select two different teacher records to merge." }, { status: 400 });
    }
    const [pRows, dRows] = await Promise.all([
      db.select().from(teachers).where(eq(teachers.id, input.primaryId)).limit(1),
      db.select().from(teachers).where(eq(teachers.id, input.duplicateId)).limit(1),
    ]);
    const primary = pRows[0];
    const dup = dRows[0];
    if (!primary || !dup) {
      return NextResponse.json({ error: "Teacher record not found." }, { status: 404 });
    }

    // Repoint matching observations & details to primary name
    await db
      .update(observations)
      .set({ teacherName: primary.name })
      .where(eq(observations.teacherName, dup.name));
    await db
      .update(observationDetails)
      .set({ teacherName: primary.name })
      .where(eq(observationDetails.teacherName, dup.name));
    await db.delete(teachers).where(eq(teachers.id, dup.id));

    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "teacher_merged",
      entityType: "teacher",
      entityId: primary.id,
      oldValue: { duplicateName: dup.name },
      newValue: { keptName: primary.name },
    });

    return NextResponse.json({ ok: true, message: `Merged "${dup.name}" into "${primary.name}".` });
  }

  const rows = await db.select().from(teachers).where(eq(teachers.id, input.id)).limit(1);
  const target = rows[0];
  if (!target) return NextResponse.json({ error: "Teacher not found." }, { status: 404 });

  if (input.action === "transfer") {
    await db
      .update(teachers)
      .set({
        campus: input.campus,
        section: input.section,
        lastUpdated: nowIso,
        updatedBy: auth.user.email,
        historyText: `${target.historyText ? `${target.historyText}\n` : ""}Transferred to ${input.campus} (${input.section}) on ${today}`,
      })
      .where(eq(teachers.id, target.id));
    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "teacher_transferred",
      entityType: "teacher",
      entityId: target.id,
      oldValue: { campus: target.campus, section: target.section },
      newValue: { campus: input.campus, section: input.section },
    });
    return NextResponse.json({ ok: true, message: `Transferred ${target.name}.` });
  }

  if (input.action === "rename") {
    const nextNorm = input.name.toLowerCase().replace(/\s+/g, " ");
    await db
      .update(teachers)
      .set({ name: input.name, normalizedName: nextNorm, lastUpdated: nowIso, updatedBy: auth.user.email })
      .where(eq(teachers.id, target.id));
    await db
      .update(observations)
      .set({ teacherName: input.name })
      .where(eq(observations.teacherName, target.name));
    return NextResponse.json({ ok: true, message: `Renamed to ${input.name}.` });
  }

  if (input.action === "set_track") {
    await db
      .update(teachers)
      .set({
        medium: input.track,
        lastUpdated: nowIso,
        updatedBy: auth.user.email,
        historyText: `${target.historyText ? `${target.historyText}\n` : ""}Placed in ${input.track} track by ${auth.user.name} on ${today}`,
      })
      .where(eq(teachers.id, target.id));
    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "teacher_track_updated",
      entityType: "teacher",
      entityId: target.id,
      oldValue: { track: target.medium || null },
      newValue: { name: target.name, track: input.track },
    });
    return NextResponse.json({
      ok: true,
      message: `Updated ${target.name} to ${teachingTrackLabel(input.track)}.`,
    });
  }

  // set_status
  await db
    .update(teachers)
    .set({
      status: input.status,
      dateLeft: input.status === "Left" ? today : null,
      lastUpdated: nowIso,
      updatedBy: auth.user.email,
    })
    .where(eq(teachers.id, target.id));
  return NextResponse.json({ ok: true, message: `${target.name} marked ${input.status}.` });
}
