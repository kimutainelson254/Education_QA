import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { SETTING_KEYS, type SettingKey } from "@/lib/settings/defaults";
import { getAllSettings, saveSettingValue } from "@/lib/settings/store";
import { todayNairobiIso } from "@/lib/qa/rules";
import { syncLegacyTermFields } from "@/lib/qa/terms";

const PatchSettingSchema = z.object({
  key: z.enum(SETTING_KEYS as [SettingKey, ...SettingKey[]]),
  value: z.unknown(),
});

export async function GET() {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  if (auth.user.role !== "HOD" || !auth.perms.has("settings.manage")) {
    return NextResponse.json(
      { error: "You do not have permission to view workspace settings." },
      { status: 403 }
    );
  }

  const snapshot = await getAllSettings(env.DB);
  return NextResponse.json({
    ...snapshot,
    canEdit: auth.perms.has("settings.manage"),
  });
}

export async function PATCH(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "settings.manage");
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = PatchSettingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid setting key or structure." }, { status: 400 });
  }

  const key = parsed.data.key;
  const val = parsed.data.value;

  // Validate setting value per key shape
  if (key === "thresholds") {
    const schema = z.object({
      lessonsPerDay: z.coerce.number().int().min(1).max(20),
      greenScoreMin: z.coerce.number().min(1).max(100),
      redScoreMax: z.coerce.number().min(0).max(99),
      watchScoreMax: z.coerce.number().min(0).max(99),
      actionOverdueDays: z.coerce.number().int().min(1).max(120),
      defaultDailyTarget: z.coerce.number().int().min(1).max(20),
      aiDailyCap: z.coerce.number().int().min(1).max(500),
      inviteExpiryDays: z.coerce.number().int().min(1).max(60),
      sessionDays: z.coerce.number().int().min(1).max(90),
    });
    const checked = schema.safeParse(val);
    if (!checked.success) {
      return NextResponse.json(
        { error: checked.error.issues[0]?.message || "Invalid threshold values." },
        { status: 400 }
      );
    }
    await saveSettingValue(env.DB, "thresholds", checked.data, auth.user);
    return NextResponse.json({ ok: true });
  }

  if (key === "education_manager_email") {
    const checked = z
      .union([z.literal(""), z.string().trim().email()])
      .safeParse(typeof val === "string" ? val.trim().toLowerCase() : val);
    if (!checked.success) {
      return NextResponse.json(
        { error: "Enter a valid Education Manager email address or leave blank." },
        { status: 400 }
      );
    }
    await saveSettingValue(
      env.DB,
      "education_manager_email",
      checked.data as "",
      auth.user
    );
    return NextResponse.json({ ok: true });
  }

  if (key === "campuses") {
    const schema = z.array(
      z.object({
        name: z.string().trim().min(1),
        sections: z.array(z.string().trim().min(1)),
        aliases: z.array(z.string().trim().min(1)).optional(),
      })
    );
    const checked = schema.safeParse(val);
    if (!checked.success) {
      return NextResponse.json({ error: "Invalid campus list structure." }, { status: 400 });
    }
    await saveSettingValue(env.DB, "campuses", checked.data, auth.user);
    return NextResponse.json({ ok: true });
  }

  if (key === "new_hargeisa_units") {
    const schema = z.array(
      z.object({
        name: z.string().trim().min(1),
        sections: z.array(z.string().trim().min(1)),
        title: z.string().trim().min(1),
        headName: z.string().trim(),
        headEmail: z.union([z.literal(""), z.string().trim().email()]),
      })
    );
    const checked = schema.safeParse(val);
    if (!checked.success) {
      return NextResponse.json({ error: "Invalid New Hargeisa unit details." }, { status: 400 });
    }
    await saveSettingValue(env.DB, "new_hargeisa_units", checked.data, auth.user);
    return NextResponse.json({ ok: true });
  }

  if (key === "report_scope") {
    const checked = z.record(z.string().trim().min(1), z.array(z.string().trim().min(1))).safeParse(val);
    if (!checked.success) {
      return NextResponse.json({ error: "Invalid report_scope JSON mapping." }, { status: 400 });
    }
    await saveSettingValue(env.DB, "report_scope", checked.data, auth.user);
    return NextResponse.json({ ok: true });
  }

  if (key === "covered_by") {
    const checked = z.record(z.string().trim().min(1), z.string().trim().min(1)).safeParse(val);
    if (!checked.success) {
      return NextResponse.json({ error: "Invalid covered_by JSON mapping." }, { status: 400 });
    }
    await saveSettingValue(env.DB, "covered_by", checked.data, auth.user);
    return NextResponse.json({ ok: true });
  }

  if (key === "role_perms") {
    const checked = z.record(z.string().trim().min(1), z.array(z.string().trim().min(1))).safeParse(val);
    if (!checked.success) {
      return NextResponse.json({ error: "Invalid role_perms matrix." }, { status: 400 });
    }
    await saveSettingValue(
      env.DB,
      "role_perms",
      checked.data as Parameters<typeof saveSettingValue<"role_perms">>[2],
      auth.user
    );
    return NextResponse.json({ ok: true });
  }

  if (key === "section_head_perms" || key === "categories" || key === "sections") {
    const checked = z.array(z.string().trim().min(1)).safeParse(val);
    if (!checked.success) {
      return NextResponse.json({ error: `Invalid string list for ${key}.` }, { status: 400 });
    }
    await saveSettingValue(env.DB, key, checked.data, auth.user);
    return NextResponse.json({ ok: true });
  }

  if (key === "academic_calendar") {
    const SemesterSchema = z.object({
      id: z.string().trim().min(1).max(80),
      name: z.string().trim().min(1).max(60),
      start: z.string().trim(),
      end: z.string().trim(),
    });
    const YearSchema = z.object({
      id: z.string().trim().min(1).max(60),
      label: z.string().trim().min(2).max(40),
      semesters: z.array(SemesterSchema).min(1),
    });
    const checked = z
      .object({
        term1Start: z.string().trim().optional().default(""),
        term1End: z.string().trim().optional().default(""),
        term2Start: z.string().trim().optional().default(""),
        term2End: z.string().trim().optional().default(""),
        activeTermId: z.string().trim().optional().default("auto"),
        academicYears: z.array(YearSchema).optional().default([]),
        holidays: z.array(z.string().trim()),
        holidayRanges: z
          .array(
            z.object({
              label: z.string().trim().max(80).optional().default(""),
              start: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
              end: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
              sections: z.array(z.string().trim()).optional().default([]),
            })
          )
          .optional()
          .default([]),
      })
      .safeParse(val);
    if (!checked.success) {
      return NextResponse.json({ error: "Invalid academic calendar fields." }, { status: 400 });
    }
    const payload = checked.data;
    const legacySynced =
      payload.academicYears.length > 0
        ? syncLegacyTermFields(payload.academicYears, todayNairobiIso(), payload)
        : {
            term1Start: payload.term1Start,
            term1End: payload.term1End,
            term2Start: payload.term2Start,
            term2End: payload.term2End,
          };
    await saveSettingValue(
      env.DB,
      "academic_calendar",
      {
        ...payload,
        ...legacySynced,
      },
      auth.user
    );
    return NextResponse.json({ ok: true });
  }

  if (key === "reminders") {
    const checked = z
      .object({
        dailyMissingEnabled: z.boolean(),
        dailyMissingHourEat: z.coerce.number().int().min(6).max(22),
        weeklyReminderEnabled: z.boolean(),
        weeklyReminderHourEat: z.coerce.number().int().min(6).max(22),
        monthlyReminderEnabled: z.boolean(),
        monthlyReminderHourEat: z.coerce.number().int().min(6).max(22),
        actionOverdueEnabled: z.boolean(),
        workplanMissingEnabled: z.boolean(),
        invitePendingEnabled: z.boolean(),
        hodLateAlertEnabled: z.boolean(),
        dailyEmailLimit: z.coerce.number().int().min(10).max(500),
      })
      .safeParse(val);
    if (!checked.success) {
      return NextResponse.json({ error: "Invalid reminder schedule settings." }, { status: 400 });
    }
    await saveSettingValue(env.DB, "reminders", checked.data, auth.user);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported setting key." }, { status: 400 });
}
