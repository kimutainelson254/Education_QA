import { NextRequest, NextResponse } from "next/server";
import { and, asc, desc, eq, gte, like, lte } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { actionItems, storedFileChunks, storedFiles, users, workplanMonthActivities, workplans } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { getAllSettings, saveSettingValue } from "@/lib/settings/store";
import type { WorkplanMemberRule } from "@/lib/settings/defaults";
import { detectWorkplanFileType, extractDocxText } from "@/lib/workplans/docx";
import { formatDateDMY } from "@/lib/qa/date-format";
import {
  addDaysIso,
  dayOfWeekUtc,
  eachDayIso,
  evaluateSchoolClosureStatus,
  formatCalendarSectionName,
  getSectionHolidayBreakdown,
  isActiveSchoolDay,
  isClosedByWorkplanActivity,
  isHolidayDate,
  isWithinSemesterCalendar,
  normalizeCalendarSection,
  todayNairobiIso,
  weekStartFor,
} from "@/lib/qa/rules";

const WP_LOCATIONS = [
  {
    loc: "Badacas",
    slots: [
      { campus: "Badacas Upper Primary", section: "Upper Primary" },
      { campus: "Badacas Secondary Boys Section", section: "Secondary" },
      { campus: "Badacas Secondary Girls Section", section: "Secondary" },
    ],
  },
  {
    loc: "200 Street",
    slots: [
      { campus: "200 Street", section: "KG" },
      { campus: "200 Street", section: "Lower Primary" },
      { campus: "200 Street", section: "Upper Primary" },
    ],
  },
  {
    loc: "New Hargeisa",
    slots: [
      { campus: "New Hargeisa Campus", section: "KG" },
      { campus: "New Hargeisa Campus", section: "Lower Primary" },
      { campus: "New Hargeisa Campus", section: "Upper Primary" },
      { campus: "New Hargeisa Campus", section: "Secondary" },
    ],
  },
  {
    loc: "Masalaha",
    slots: [
      { campus: "Masalaha KG", section: "KG" },
      { campus: "Masalaha Primary", section: "Lower Primary" },
      { campus: "Masalaha Primary", section: "Upper Primary" },
      { campus: "Masalaha Secondary", section: "Secondary" },
    ],
  },
];

const WP_ALT = [
  { loc: "Town", campus: "Main KG", section: "KG" },
  { loc: "Sacadadiin", campus: "Sacadadiin Campus", section: "Lower Primary" },
];

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const UpdateSlotSchema = z.object({
  action: z.literal("update_slot"),
  workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  location: z.string().trim().min(1),
  campus: z.string().trim().min(1),
  sectionVisited: z.string().trim().optional().default(""),
  focusNotes: z.string().trim().optional().default(""),
  officerEmail: z.string().trim().email().optional(),
  applyToTeam: z.boolean().optional().default(false),
});

const MemberRuleSchema = z.object({
  id: z.string().trim().min(1).max(80),
  officerEmail: z.string().trim().email(),
  officerName: z.string().trim().min(1).max(120),
  scope: z.enum(["always", "month"]),
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  campus: z.string().trim().optional(),
  campuses: z.array(z.string().trim().min(1)).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  alternativeAction: z.enum(["auto_campus", "main_office", "off_visit", "other_campus"]),
  alternativeCampus: z.string().trim().optional(),
  reason: z.string().trim().min(1).max(200),
});

const GenerateMonthSchema = z.object({
  action: z.literal("generate_month"),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  officerEmails: z.array(z.string().trim().email()).optional(),
  memberRules: z.array(MemberRuleSchema).optional(),
  activities: z
    .array(
      z.object({
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        activityType: z.enum([
          "revision",
          "mid_exams",
          "end_exams",
          "closed",
          "office",
          "no_obs_campus",
          "no_obs_office",
          "other",
        ]),
        label: z.string().trim().min(1).max(120),
      })
    )
    .optional()
    .default([]),
});

const ROLE_ORDER: Record<string, number> = {
  HOD: 0,
  QUASO: 1,
  "Data Analyst": 2,
};

function ruleCampusesList(r: WorkplanMemberRule): string[] {
  const out = new Set<string>();
  for (const c of r.campuses || []) {
    const clean = c.trim();
    if (clean) out.add(clean);
  }
  if (r.campus?.trim()) out.add(r.campus.trim());
  return Array.from(out);
}

function collectExcludedCampusesForMember(
  officerEmail: string,
  workDate: string,
  rules: WorkplanMemberRule[]
): Set<string> {
  const emailLow = officerEmail.trim().toLowerCase();
  const excluded = new Set<string>();
  for (const r of rules) {
    if (r.officerEmail.trim().toLowerCase() !== emailLow) continue;
    if (r.startDate && r.endDate) {
      if (workDate < r.startDate || workDate > r.endDate) continue;
    }
    for (const c of ruleCampusesList(r)) {
      excluded.add(c.toLowerCase());
    }
  }
  return excluded;
}

function findMatchingMemberRule(
  officerEmail: string,
  workDate: string,
  teamCampus: string,
  rules: WorkplanMemberRule[]
): WorkplanMemberRule | null {
  const emailLow = officerEmail.trim().toLowerCase();
  const teamLow = teamCampus.trim().toLowerCase();
  const isMainOffice = teamLow === "main office";
  // Prefer specific date-range exceptions before standing campus rules
  for (const r of rules) {
    if (r.officerEmail.trim().toLowerCase() !== emailLow) continue;
    if (r.startDate && r.endDate && workDate >= r.startDate && workDate <= r.endDate) {
      const list = ruleCampusesList(r).map((c) => c.toLowerCase());
      if (list.length === 0 || (!isMainOffice && list.includes(teamLow))) {
        return r;
      }
    }
  }
  if (!isMainOffice) {
    for (const r of rules) {
      if (r.officerEmail.trim().toLowerCase() !== emailLow) continue;
      if (r.startDate || r.endDate) continue;
      const list = ruleCampusesList(r).map((c) => c.toLowerCase());
      if (list.includes(teamLow)) {
        return r;
      }
    }
  }
  return null;
}

function buildAllCandidateSlots(
  settingsCampuses: Array<{ name: string; sections: string[] }>
): Array<{ loc: string; campus: string; section: string }> {
  const slots: Array<{ loc: string; campus: string; section: string }> = [];
  const seen = new Set<string>();
  const pushSlot = (loc: string, campus: string, section: string) => {
    const key = `${campus.toLowerCase()}|${section.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    slots.push({ loc, campus, section });
  };
  for (const L of WP_LOCATIONS) {
    for (const s of L.slots) pushSlot(L.loc, s.campus, s.section);
  }
  for (const a of WP_ALT) pushSlot(a.loc, a.campus, a.section);
  for (const c of settingsCampuses) {
    pushSlot(c.name, c.name, c.sections[0] || "Primary");
  }
  return slots;
}

function applyMemberRuleToSlot(
  teamCampus: string,
  rule: WorkplanMemberRule,
  autoCtx?: {
    officerEmail: string;
    workDate: string;
    rules: WorkplanMemberRule[];
    allSlots: Array<{ loc: string; campus: string; section: string }>;
    closedSections: Set<string>;
    cursor: number;
    prevAutoCampus?: string;
    noObsDay?: boolean;
  }
): { location: string; campus: string; sectionVisited: string; focusNotes: string; pickedAutoCampus?: string } {
  const reason = rule.reason.trim();
  if (rule.alternativeAction === "auto_campus" && autoCtx) {
    const teamLow = teamCampus.trim().toLowerCase();
    const excluded = collectExcludedCampusesForMember(
      autoCtx.officerEmail,
      autoCtx.workDate,
      autoCtx.rules
    );
    const eligible = autoCtx.allSlots.filter((slot) => {
      const cLow = slot.campus.trim().toLowerCase();
      if (cLow === teamLow || cLow === "main office") return false;
      if (excluded.has(cLow)) return false;
      const sec = normalizeCalendarSection(slot.section);
      if (sec && autoCtx.closedSections.has(sec)) return false;
      return true;
    });
    if (eligible.length > 0) {
      let pool = eligible;
      if (autoCtx.prevAutoCampus && eligible.length > 1) {
        const filtered = eligible.filter(
          (s) => s.campus.toLowerCase() !== autoCtx.prevAutoCampus!.toLowerCase()
        );
        if (filtered.length > 0) pool = filtered;
      }
      const chosen = pool[autoCtx.cursor % pool.length];
      return {
        location: chosen.loc,
        campus: chosen.campus,
        sectionVisited: chosen.section,
        focusNotes: `Separate visit (not joining ${teamCampus}): ${reason}${
          autoCtx.noObsDay ? " (No lesson observations scheduled)" : ""
        }`,
        pickedAutoCampus: chosen.campus,
      };
    }
  }
  if (rule.alternativeAction === "off_visit") {
    return {
      location: "Not Visiting",
      campus: "Not Visiting",
      sectionVisited: "Away from team",
      focusNotes: `Not visiting ${teamCampus}: ${reason}`,
    };
  }
  if (rule.alternativeAction === "other_campus" && rule.alternativeCampus?.trim()) {
    const alt = rule.alternativeCampus.trim();
    return {
      location: alt,
      campus: alt,
      sectionVisited: "Separate visit",
      focusNotes: `Separate visit (not joining ${teamCampus}): ${reason}`,
    };
  }
  return {
    location: "Main Office",
    campus: "Main Office",
    sectionVisited: "Office Work",
    focusNotes: `Not visiting ${teamCampus}: ${reason}`,
  };
}

const ClearMonthSchema = z.object({
  action: z.literal("clear_month"),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  includeManual: z.boolean().optional().default(false),
});

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "workplan");
  if ("response" in auth) return auth.response;

  const today = todayNairobiIso();
  const sp = request.nextUrl.searchParams;
  const reqMonth = (sp.get("month") || "").trim();
  const mode = (sp.get("mode") || "").trim();
  const reqWs = sp.get("weekStart");
  const ws = weekStartFor(reqWs && /^\d{4}-\d{2}-\d{2}$/.test(reqWs) ? reqWs : today);
  const thu = addDaysIso(ws, 5);
  const month =
    mode === "month" && /^\d{4}-\d{2}$/.test(reqMonth) ? reqMonth : ws.slice(0, 7);

  const days = (() => {
    if (mode === "month") {
      const [y, m] = month.split("-").map(Number);
      const nextYm = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
      const lastDay = addDaysIso(`${nextYm}-01`, -1);
      return eachDayIso(`${month}-01`, lastDay, 35);
    }
    return eachDayIso(ws, thu);
  })();

  const db = getDb(env.DB);
  const [{ values: settings }, scopedRows, activities, activeUsers] = await Promise.all([
    getAllSettings(env.DB),
    mode === "month"
      ? db
          .select()
          .from(workplans)
          .where(like(workplans.workDate, `${month}-%`))
          .orderBy(asc(workplans.workDate))
      : db
          .select()
          .from(workplans)
          .where(and(gte(workplans.workDate, ws), lte(workplans.workDate, thu)))
          .orderBy(desc(workplans.workDate)),
    db.select().from(workplanMonthActivities).where(eq(workplanMonthActivities.month, month)),
    db
      .select({
        name: users.name,
        email: users.email,
        role: users.role,
        section: users.section,
        status: users.status,
      })
      .from(users)
      .where(eq(users.status, "Active")),
  ]);

  const weekRows = scopedRows;

  const myEmailLow = auth.user.email.trim().toLowerCase();
  const officerMap = new Map<
    string,
    { name: string; email: string; role: string; section: string; isMe: boolean }
  >();

  // Put signed-in user first in the roster
  officerMap.set(myEmailLow, {
    name: auth.user.name,
    email: auth.user.email,
    role: auth.user.role,
    section: auth.user.section || "",
    isMe: true,
  });

  const deptUsers = activeUsers
    .filter(
      (u) =>
        (u.role === "HOD" || u.role === "QUASO" || u.role === "Data Analyst") &&
        u.email.trim().toLowerCase() !== myEmailLow
    )
    .sort((a, b) => {
      const ra = ROLE_ORDER[a.role] ?? 9;
      const rb = ROLE_ORDER[b.role] ?? 9;
      return ra !== rb ? ra - rb : a.name.localeCompare(b.name);
    });

  for (const u of deptUsers) {
    const key = u.email.trim().toLowerCase();
    if (!officerMap.has(key)) {
      officerMap.set(key, {
        name: u.name,
        email: u.email,
        role: u.role,
        section: u.section || "",
        isMe: false,
      });
    }
  }

  for (const r of weekRows) {
    const emailLow = (r.officerEmail || "").trim().toLowerCase();
    const nameKey = (r.officerName || "").trim();
    if (!nameKey) continue;
    const matchedByEmail = emailLow && officerMap.has(emailLow);
    const matchedByName = Array.from(officerMap.values()).some(
      (o) => o.name.trim().toLowerCase() === nameKey.toLowerCase()
    );
    if (!matchedByEmail && !matchedByName) {
      officerMap.set(emailLow || `name:${nameKey.toLowerCase()}`, {
        name: nameKey,
        email: r.officerEmail || "",
        role: "QUASO",
        section: r.section || "",
        isMe: false,
      });
    }
  }

  const closedDays: Record<string, string> = {};
  const partialDays: Record<string, string> = {};
  for (const dIso of days) {
    if (!isWithinSemesterCalendar(dIso, settings.academic_calendar)) {
      closedDays[dIso] = "Semester break";
      continue;
    }
    if ((settings.academic_calendar.holidays || []).includes(dIso)) {
      closedDays[dIso] = "Public holiday";
      continue;
    }
    const actClosed = isClosedByWorkplanActivity(dIso, activities);
    if (actClosed) {
      closedDays[dIso] = actClosed.label || "Schools closed";
      continue;
    }
    const bd = getSectionHolidayBreakdown(dIso, settings.academic_calendar, activities);
    if (bd.closedSections.length > 0 && bd.openSections.length === 0) {
      closedDays[dIso] = bd.rangeLabels.join(" · ") || "Holiday break";
    } else if (bd.closedSections.length > 0) {
      partialDays[dIso] = `${bd.closedSections.map(formatCalendarSectionName).join(", ")} off`;
    }
  }
  const closureStatus = evaluateSchoolClosureStatus({
    dateIso: today,
    calendar: settings.academic_calendar,
    closedActivities: activities,
  });
  const weekEndWed = addDaysIso(ws, 4);
  const weekSchoolDays = eachDayIso(ws, weekEndWed, 7).filter((d) =>
    isActiveSchoolDay(d, settings.academic_calendar, activities)
  ).length;

  return NextResponse.json({
    weekStart: ws,
    weekEnd: thu,
    today,
    month,
    days,
    currentUser: {
      name: auth.user.name,
      role: auth.user.role,
      email: auth.user.email,
    },
    officers: Array.from(officerMap.values()),
    canBuild: auth.perms.has("workplan.build") || auth.user.role === "HOD",
    canEditAll: auth.user.role === "HOD",
    campuses: settings.campuses,
    calendar: settings.academic_calendar,
    closureStatus,
    closedDays,
    partialDays,
    weekSchoolDays,
    activities,
    memberRules: (settings.workplan_member_rules || []).filter(
      (r) => r.scope === "always" || !r.month || r.month === month
    ),
    rows: weekRows,
  });
}

export async function POST(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "workplan");
  if ("response" in auth) return auth.response;

  const db = getDb(env.DB);
  const nowIso = new Date().toISOString();
  const ct = request.headers.get("content-type") || "";

  if (ct.includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("file");
    const workDate = String(form.get("workDate") || todayNairobiIso()).trim();
    const campus = String(form.get("campus") || "Department").trim() || "Department";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Select a PDF, image, or document workplan file to upload." },
        { status: 400 }
      );
    }
    if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Uploaded workplan file must be between 1 byte and 5 MB." },
        { status: 400 }
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const detected = detectWorkplanFileType(bytes);
    if (!detected) {
      return NextResponse.json(
        { error: "Unsupported file format. Upload a valid PDF, PNG/JPG/WEBP image, or .docx document." },
        { status: 400 }
      );
    }

    let extractedText = "";
    if (detected.kind === "docx") {
      const extracted = await extractDocxText(bytes);
      if (!extracted.ok) {
        return NextResponse.json(
          { error: extracted.error || "Could not read the uploaded document contents." },
          { status: 400 }
        );
      }
      extractedText = extracted.text;
    }

    const fileId = crypto.randomUUID();
    await db.insert(storedFiles).values({
      id: fileId,
      fileName: file.name.slice(0, 120),
      mimeType: detected.mime,
      sizeBytes: bytes.length,
      uploadedByEmail: auth.user.email,
      createdAt: nowIso,
    });

    let binary = "";
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    const b64 = btoa(binary);
    const CHUNK_SIZE = 48000;
    for (let offset = 0, idx = 0; offset < b64.length; offset += CHUNK_SIZE, idx++) {
      await db.insert(storedFileChunks).values({
        id: `${fileId}:${idx}`,
        fileId,
        chunkIndex: idx,
        dataBase64: b64.slice(offset, offset + CHUNK_SIZE),
      });
    }

    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(workDate) ? workDate : todayNairobiIso();
    const dow = dayOfWeekUtc(validDate);
    const fileUrl = `/api/files/${fileId}`;
    const excerpt = extractedText.slice(0, 600);

    const existing = await db
      .select()
      .from(workplans)
      .where(and(eq(workplans.officerEmail, auth.user.email), eq(workplans.workDate, validDate)))
      .limit(1);

    const wpId = existing[0]?.id || crypto.randomUUID();
    if (existing[0]) {
      await db
        .update(workplans)
        .set({
          fileUrl,
          fileId,
          focusNotes: existing[0].focusNotes || excerpt || `Attached workplan (${file.name})`,
          updatedAt: nowIso,
        })
        .where(eq(workplans.id, wpId));
    } else {
      await db.insert(workplans).values({
        id: wpId,
        officerName: auth.user.name,
        officerEmail: auth.user.email,
        section: auth.user.section || "Department",
        workDate: validDate,
        dayName: DAY_NAMES[dow] || "",
        location: campus,
        campus,
        sectionVisited: detected.label,
        focusNotes: excerpt || `Attached workplan (${file.name})`,
        source: detected.kind === "docx" ? "DocxUpload" : "FileUpload",
        fileUrl,
        fileId,
        updatedAt: nowIso,
        rowHash: `app:wp:file:${wpId}:${nowIso}`,
        sourceSheet: "App",
        importedAt: nowIso,
      });
    }

    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "workplan_file_uploaded",
      entityType: "workplan",
      entityId: wpId,
      newValue: {
        fileName: file.name,
        kind: detected.kind,
        workDate: validDate,
        chars: extractedText.length,
      },
    });

    return NextResponse.json({
      ok: true,
      fileUrl,
      mimeType: detected.mime,
      fileKind: detected.kind,
      fileName: file.name,
      extractedText,
      message: `Uploaded ${file.name} for ${formatDateDMY(validDate)}.`,
    });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const action = (body as { action?: string })?.action;

  if (action === "update_slot") {
    const parsed = UpdateSlotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid slot details." }, { status: 400 });
    }
    const d = parsed.data;

    if (d.applyToTeam) {
      if (auth.user.role !== "HOD") {
        return NextResponse.json(
          { error: "Only the Head of QA can update the whole QUASO team at once." },
          { status: 403 }
        );
      }
      const [{ values: settings }, activeUsers] = await Promise.all([
        getAllSettings(env.DB),
        db
          .select({ name: users.name, email: users.email, role: users.role, section: users.section, status: users.status })
          .from(users)
          .where(eq(users.status, "Active")),
      ]);
      const monthKey = d.workDate.slice(0, 7);
      const activeRules = (settings.workplan_member_rules || []).filter(
        (r) => r.scope === "always" || !r.month || r.month === monthKey
      );
      const teamMembers = activeUsers.filter((u) => u.role === "HOD" || u.role === "QUASO");
      if (!teamMembers.some((m) => m.email.toLowerCase() === auth.user.email.toLowerCase())) {
        teamMembers.unshift({
          name: auth.user.name,
          email: auth.user.email,
          role: auth.user.role,
          section: auth.user.section || "Department",
          status: "Active",
        });
      }
      const dow = dayOfWeekUtc(d.workDate);
      const isMainOffice = d.campus.trim().toLowerCase() === "main office";
      const allSlots = buildAllCandidateSlots(settings.campuses);
      const dayBd = getSectionHolidayBreakdown(d.workDate, settings.academic_calendar);
      const closedSet = new Set<string>(dayBd.closedSections);
      let autoCursor = 0;
      let updatedCount = 0;
      for (const member of teamMembers) {
        const matchedRule = findMatchingMemberRule(member.email, d.workDate, d.campus, activeRules);
        const resolved = matchedRule
          ? applyMemberRuleToSlot(d.campus, matchedRule, {
              officerEmail: member.email,
              workDate: d.workDate,
              rules: activeRules,
              allSlots,
              closedSections: closedSet,
              cursor: autoCursor++,
            })
          : {
              location: d.location,
              campus: d.campus,
              sectionVisited: isMainOffice ? "" : d.sectionVisited || "",
              focusNotes: d.focusNotes || "",
            };
        const existing = await db
          .select({ id: workplans.id })
          .from(workplans)
          .where(and(eq(workplans.officerEmail, member.email), eq(workplans.workDate, d.workDate)))
          .limit(1);
        const id = existing[0]?.id || crypto.randomUUID();
        const values = {
          officerName: member.name,
          officerEmail: member.email,
          section: member.section || "Department",
          workDate: d.workDate,
          dayName: DAY_NAMES[dow] || "",
          location: resolved.location,
          campus: resolved.campus,
          sectionVisited: resolved.sectionVisited || null,
          focusNotes: resolved.focusNotes || null,
          source: "App",
          updatedAt: nowIso,
          rowHash: `app:wp:${id}:${nowIso}`,
          sourceSheet: "App",
          importedAt: nowIso,
        };
        if (existing[0]) {
          await db.update(workplans).set(values).where(eq(workplans.id, id));
        } else {
          await db.insert(workplans).values({ id, ...values });
        }
        updatedCount++;
      }
      return NextResponse.json({
        ok: true,
        message: `Updated ${updatedCount} QA team member(s) for ${formatDateDMY(d.workDate)} (${d.campus}).`,
      });
    }

    let targetEmail = auth.user.email;
    let targetName = auth.user.name;
    let targetSection = auth.user.section || "Department";
    if (d.officerEmail && d.officerEmail.toLowerCase() !== auth.user.email.toLowerCase()) {
      if (auth.user.role !== "HOD") {
        return NextResponse.json(
          { error: "Only the Head of QA can update another officer's workplan." },
          { status: 403 }
        );
      }
      const uRow = await db
        .select({ name: users.name, email: users.email, section: users.section })
        .from(users)
        .where(eq(users.email, d.officerEmail))
        .limit(1);
      if (!uRow[0]) {
        return NextResponse.json({ error: "Officer account not found." }, { status: 404 });
      }
      targetEmail = uRow[0].email;
      targetName = uRow[0].name;
      targetSection = uRow[0].section || "Department";
    }

    const dow = dayOfWeekUtc(d.workDate);
    const existing = await db
      .select({ id: workplans.id })
      .from(workplans)
      .where(and(eq(workplans.officerEmail, targetEmail), eq(workplans.workDate, d.workDate)))
      .limit(1);

    const id = existing[0]?.id || crypto.randomUUID();
    const rowHash = `app:wp:${id}:${nowIso}`;
    const isMainOffice = d.campus.trim().toLowerCase() === "main office";
    const isNotVisiting = d.campus.trim().toLowerCase() === "not visiting";
    const values = {
      officerName: targetName,
      officerEmail: targetEmail,
      section: targetSection,
      workDate: d.workDate,
      dayName: DAY_NAMES[dow] || "",
      location: d.location,
      campus: d.campus,
      sectionVisited: isMainOffice
        ? null
        : isNotVisiting
          ? d.sectionVisited || "Away from team"
          : d.sectionVisited || null,
      focusNotes: d.focusNotes || null,
      source: "App",
      updatedAt: nowIso,
      rowHash,
      sourceSheet: "App",
      importedAt: nowIso,
    };

    if (existing[0]) {
      await db.update(workplans).set(values).where(eq(workplans.id, id));
    } else {
      await db.insert(workplans).values({ id, ...values });
    }
    return NextResponse.json({
      ok: true,
      message: `Updated ${targetName} for ${formatDateDMY(d.workDate)} (${d.campus}).`,
    });
  }

  if (action === "generate_month") {
    if (!auth.perms.has("workplan.build") && auth.user.role !== "HOD") {
      return NextResponse.json(
        { error: "Only the Head of QA can generate a monthly schedule." },
        { status: 403 }
      );
    }

    const parsed = GenerateMonthSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Choose a valid YYYY-MM month." }, { status: 400 });
    }
    const { month, activities, officerEmails, memberRules } = parsed.data;
    const [{ values: settings }, openActs, activeUsers] = await Promise.all([
      getAllSettings(env.DB),
      db.select().from(actionItems),
      db
        .select({
          name: users.name,
          email: users.email,
          role: users.role,
          section: users.section,
          status: users.status,
        })
        .from(users)
        .where(eq(users.status, "Active")),
    ]);

    // Merge & persist recurring + monthly member exceptions
    let nextAllRules: WorkplanMemberRule[] = settings.workplan_member_rules || [];
    if (memberRules !== undefined) {
      const preservedOtherMonthRules = nextAllRules.filter(
        (r) => r.scope === "month" && r.month && r.month !== month
      );
      const cleanIncoming = memberRules.map((r) => ({
        ...r,
        month: r.scope === "month" ? r.month || month : undefined,
      }));
      nextAllRules = [...preservedOtherMonthRules, ...cleanIncoming];
      await saveSettingValue(env.DB, "workplan_member_rules", nextAllRules, auth.user);
    }
    const activeRules = nextAllRules.filter(
      (r) => r.scope === "always" || !r.month || r.month === month
    );

    // Build target team: HOD + selected QUASO officers (Data Analyst always excluded so they keep their own plan)
    const eligibleTeam = activeUsers.filter((u) => u.role === "HOD" || u.role === "QUASO");
    if (!eligibleTeam.some((u) => u.email.toLowerCase() === auth.user.email.toLowerCase())) {
      eligibleTeam.unshift({
        name: auth.user.name,
        email: auth.user.email,
        role: auth.user.role,
        section: auth.user.section || "Department",
        status: "Active",
      });
    }
    const requestedEmailSet =
      officerEmails && officerEmails.length > 0
        ? new Set(officerEmails.map((e) => e.trim().toLowerCase()))
        : null;
    const targetOfficers = requestedEmailSet
      ? eligibleTeam.filter((u) => requestedEmailSet.has(u.email.trim().toLowerCase()))
      : eligibleTeam;
    if (targetOfficers.length === 0) {
      return NextResponse.json(
        { error: "Select at least one HOD or QUASO member to fill the workplan." },
        { status: 400 }
      );
    }

    // Save month activities
    await db
      .delete(workplanMonthActivities)
      .where(eq(workplanMonthActivities.month, month));
    for (const act of activities) {
      await db.insert(workplanMonthActivities).values({
        id: crypto.randomUUID(),
        month,
        activityType: act.activityType,
        label: act.label,
        startDate: act.startDate,
        endDate: act.endDate,
        updatedAt: nowIso,
      });
    }

    const cal = settings.academic_calendar;
    const isClosedByCalendar = (iso: string) =>
      isHolidayDate(iso, cal.holidays, cal.holidayRanges) || !isWithinSemesterCalendar(iso, cal);

    const openActCounts = new Map<string, number>();
    for (const a of openActs) {
      if ((a.status || "Open") === "Open" && a.campus) {
        openActCounts.set(a.campus, (openActCounts.get(a.campus) || 0) + 1);
      }
    }

    const [y, m] = month.split("-").map(Number);
    const nextYm = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
    const lastDay = addDaysIso(`${nextYm}-01`, -1);
    const monthDays = eachDayIso(`${month}-01`, lastDay, 35);

    const weeks: Array<{ ws: string; days: Array<{ date: string; dow: number; dayName: string }> }> = [];
    for (const iso of monthDays) {
      const dow = dayOfWeekUtc(iso);
      if (dow === 5) continue; // Friday weekend
      const ws = weekStartFor(iso);
      let w = weeks.find((x) => x.ws === ws);
      if (!w) {
        w = { ws, days: [] };
        weeks.push(w);
      }
      w.days.push({ date: iso, dow, dayName: DAY_NAMES[dow] });
    }

    const generatedRows: Array<{
      workDate: string;
      dayName: string;
      location: string;
      campus: string;
      sectionVisited: string;
      focusNotes: string;
    }> = [];

    let prevLastLoc = "";
    weeks.forEach((w, wi) => {
      const altPick = WP_ALT[wi % 2];
      const pool = WP_LOCATIONS.map((L) => {
        const slot = L.slots[wi % L.slots.length];
        return { loc: L.loc, campus: slot.campus, section: slot.section };
      });
      pool.push({ loc: altPick.loc, campus: altPick.campus, section: altPick.section });
      if (prevLastLoc && pool.length > 1 && pool[0].loc === prevLastLoc) {
        [pool[0], pool[1]] = [pool[1], pool[0]];
      }

      let vi = 0;
      for (const d of w.days) {
        const act = activities.find((a) => d.date >= a.startDate && d.date <= a.endDate);
        if ((act && act.activityType === "closed") || isClosedByCalendar(d.date)) {
          continue;
        }
        if (
          (act && (act.activityType === "office" || act.activityType === "no_obs_office")) ||
          d.dow === 4
        ) {
          const isNoObs = act?.activityType === "no_obs_office";
          generatedRows.push({
            workDate: d.date,
            dayName: d.dayName,
            location: "Main Office",
            campus: "Main Office",
            sectionVisited: "Office / Admin",
            focusNotes: act
              ? isNoObs
                ? `${act.label}: Office planning & standards review (no lesson observations scheduled).`
                : `${act.label}: Office work, report compilation and meetings.`
              : "Office work, report compilation and meetings.",
          });
          continue;
        }
        const dayBd = getSectionHolidayBreakdown(d.date, cal, activities);
        const closedSet = new Set(dayBd.closedSections);
        const openPool =
          closedSet.size > 0
            ? pool.filter((slot) => {
                const sec = normalizeCalendarSection(slot.section);
                return !sec || !closedSet.has(sec);
              })
            : pool;
        if (openPool.length === 0) continue;
        const pick = openPool[vi % openPool.length];
        vi++;
        prevLastLoc = pick.loc;
        const openN = openActCounts.get(pick.campus) || 0;
        const isCampusNoObs =
          act?.activityType === "no_obs_campus" ||
          act?.activityType === "revision" ||
          act?.activityType === "mid_exams" ||
          act?.activityType === "end_exams";
        generatedRows.push({
          workDate: d.date,
          dayName: d.dayName,
          location: pick.loc,
          campus: pick.campus,
          sectionVisited: pick.section,
          focusNotes: act
            ? isCampusNoObs
              ? `${act.label}: Campus monitoring & support (no lesson observations scheduled).`
              : `${act.label}: campus monitoring & QA support.`
            : openN > 0
              ? `Observe 3 lessons; follow up on ${openN} open action item(s).`
              : "Observe 3 lessons; routine QA checks.",
        });
      }
    });

    // Clear stale Builder-generated rows in this month for targeted team officers (keeps Data Analyst & uploaded docs safe)
    const targetEmailSet = new Set(targetOfficers.map((u) => u.email.trim().toLowerCase()));
    const existingMonthRows = await db
      .select({
        id: workplans.id,
        officerEmail: workplans.officerEmail,
        workDate: workplans.workDate,
        source: workplans.source,
        fileUrl: workplans.fileUrl,
      })
      .from(workplans)
      .where(like(workplans.workDate, `${month}-%`));

    const existingByOfficerDate = new Map<string, { id: string; source: string | null; fileUrl: string | null }>();
    for (const row of existingMonthRows) {
      const emailLow = (row.officerEmail || "").trim().toLowerCase();
      if (!targetEmailSet.has(emailLow)) continue;
      if (row.source === "Builder" && !row.fileUrl) {
        await db.delete(workplans).where(eq(workplans.id, row.id));
      } else if (row.workDate) {
        existingByOfficerDate.set(`${emailLow}:${row.workDate}`, {
          id: row.id,
          source: row.source,
          fileUrl: row.fileUrl,
        });
      }
    }

    // Write generated schedule for HOD + selected QUASO team members (applying any member exception + reason)
    const allSlots = buildAllCandidateSlots(settings.campuses);
    let savedEntries = 0;
    let exceptionCount = 0;
    for (let mi = 0; mi < targetOfficers.length; mi++) {
      const member = targetOfficers[mi];
      const memberEmailLow = member.email.trim().toLowerCase();
      let autoCursor = mi;
      let prevAutoCampus = "";
      for (const g of generatedRows) {
        const matchedRule = findMatchingMemberRule(memberEmailLow, g.workDate, g.campus, activeRules);
        const dayBd = getSectionHolidayBreakdown(g.workDate, cal, activities);
        const act = activities.find((a) => g.workDate >= a.startDate && g.workDate <= a.endDate);
        const noObsDay = Boolean(
          act &&
            (act.activityType === "no_obs_campus" ||
              act.activityType === "no_obs_office" ||
              act.activityType === "revision" ||
              act.activityType === "mid_exams" ||
              act.activityType === "end_exams")
        );
        const applied = matchedRule
          ? applyMemberRuleToSlot(g.campus, matchedRule, {
              officerEmail: memberEmailLow,
              workDate: g.workDate,
              rules: activeRules,
              allSlots,
              closedSections: new Set<string>(dayBd.closedSections),
              cursor: autoCursor++,
              prevAutoCampus,
              noObsDay,
            })
          : {
              location: g.location,
              campus: g.campus,
              sectionVisited: g.sectionVisited,
              focusNotes: g.focusNotes,
            };
        if (applied.pickedAutoCampus) prevAutoCampus = applied.pickedAutoCampus;
        if (matchedRule) exceptionCount++;

        const existing = existingByOfficerDate.get(`${memberEmailLow}:${g.workDate}`);
        const id = existing?.id || crypto.randomUUID();
        const values = {
          officerName: member.name,
          officerEmail: member.email,
          section: member.section || "Department",
          workDate: g.workDate,
          dayName: g.dayName,
          location: applied.location,
          campus: applied.campus,
          sectionVisited: applied.sectionVisited,
          focusNotes: applied.focusNotes,
          source: "Builder",
          updatedAt: nowIso,
          rowHash: `app:wp:${id}:${nowIso}`,
          sourceSheet: "App",
          importedAt: nowIso,
        };
        if (existing) {
          await db.update(workplans).set(values).where(eq(workplans.id, id));
        } else {
          await db.insert(workplans).values({ id, ...values });
        }
        savedEntries++;
      }
    }

    await saveSettingValue(env.DB, "academic_calendar", cal, auth.user);
    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "workplan_month_generated",
      entityType: "workplan",
      entityId: month,
      newValue: {
        generatedDays: generatedRows.length,
        savedEntries,
        teamMembers: targetOfficers.map((o) => o.name),
        exceptionsApplied: exceptionCount,
      },
    });

    return NextResponse.json({
      ok: true,
      generatedDays: generatedRows.length,
      teamCount: targetOfficers.length,
      exceptionsApplied: exceptionCount,
      message: `Generated ${generatedRows.length} school day(s) across ${targetOfficers.length} QA team member(s) for ${month}${
        exceptionCount > 0 ? ` (${exceptionCount} member exception(s) applied with reasons)` : ""
      }. Data Analyst workplans kept separate.`,
    });
  }

  if (action === "clear_month") {
    if (!auth.perms.has("workplan.build") && auth.user.role !== "HOD") {
      return NextResponse.json(
        { error: "Only the Head of QA can clear a monthly schedule." },
        { status: 403 }
      );
    }

    const parsed = ClearMonthSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Choose a valid YYYY-MM month to clear." }, { status: 400 });
    }
    const { month, includeManual } = parsed.data;

    const [existingRows, analystRows] = await Promise.all([
      db
        .select({
          id: workplans.id,
          officerEmail: workplans.officerEmail,
          source: workplans.source,
          fileUrl: workplans.fileUrl,
        })
        .from(workplans)
        .where(like(workplans.workDate, `${month}-%`)),
      db
        .select({ email: users.email })
        .from(users)
        .where(eq(users.role, "Data Analyst")),
    ]);

    const analystEmails = new Set(analystRows.map((a) => a.email.trim().toLowerCase()));

    const targetIds = existingRows
      .filter((r) => {
        if (r.fileUrl) return false; // Always preserve uploaded document rows
        const emailLow = (r.officerEmail || "").trim().toLowerCase();
        if (emailLow && analystEmails.has(emailLow)) return false; // Data Analyst prepares his own schedule
        if (includeManual) return true;
        return r.source === "Builder";
      })
      .map((r) => r.id);

    for (const id of targetIds) {
      await db.delete(workplans).where(eq(workplans.id, id));
    }

    const deletedActs = await db
      .select({ id: workplanMonthActivities.id })
      .from(workplanMonthActivities)
      .where(eq(workplanMonthActivities.month, month));
    if (deletedActs.length > 0) {
      await db
        .delete(workplanMonthActivities)
        .where(eq(workplanMonthActivities.month, month));
    }

    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "workplan_month_cleared",
      entityType: "workplan",
      entityId: month,
      oldValue: {
        clearedRows: targetIds.length,
        clearedActivities: deletedActs.length,
        includeManual,
      },
    });

    const preservedUploaded = existingRows.filter((r) => Boolean(r.fileUrl)).length;
    return NextResponse.json({
      ok: true,
      clearedRows: targetIds.length,
      clearedActivities: deletedActs.length,
      message: `Cleared ${targetIds.length} scheduled day(s) for ${month}${
        preservedUploaded > 0 ? ` (${preservedUploaded} uploaded document row(s) kept safe)` : ""
      }.`,
    });
  }

  return NextResponse.json({ error: "Unsupported workplan action." }, { status: 400 });
}
