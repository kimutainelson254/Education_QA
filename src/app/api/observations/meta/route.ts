import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { teachers } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { getAllSettings } from "@/lib/settings/store";
import {
  APP_B_OBSERVER_GROUPS,
  APP_B_OBSERVER_TITLES,
  APP_B_SCHOOL_DATA,
  normalizeTeacherLookupKey,
} from "@/lib/qa/app-b-rubrics";

function inferObserverTitle(name: string, role: string): string {
  const exact = APP_B_OBSERVER_TITLES[name.trim()];
  if (exact) return exact;
  if (role === "HOD") return "HOD - QA";
  if (role === "QUASO") return "QA";
  if (role === "Education Manager") return "Education Manager";
  return "";
}

export async function GET() {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  const canLessonForm = auth.user.role === "HOD" || auth.perms.has("lesson.observation");
  if (!canLessonForm) {
    return NextResponse.json(
      { error: "Your account does not have permission to open the lesson observation form." },
      { status: 403 }
    );
  }

  const db = getDb(env.DB);
  const [{ values: settings }, activeTeachers] = await Promise.all([
    getAllSettings(env.DB),
    db.select().from(teachers).where(eq(teachers.status, "Active")),
  ]);

  const schoolData: Record<string, Record<string, string[]>> = {};

  for (const [campus, sections] of Object.entries(APP_B_SCHOOL_DATA)) {
    schoolData[campus] = {};
    for (const [section, list] of Object.entries(sections)) {
      schoolData[campus][section] = [...list];
    }
  }

  for (const c of settings.campuses) {
    if (!schoolData[c.name]) schoolData[c.name] = {};
    for (const sec of c.sections) {
      if (!schoolData[c.name][sec]) schoolData[c.name][sec] = [];
    }
  }

  for (const t of activeTeachers) {
    const campus = String(t.campus || "").trim();
    const section = String(t.section || "").trim();
    const name = String(t.name || "").replace(/\s+/g, " ").trim();
    if (!campus || !section || !name) continue;
    if (!schoolData[campus]) schoolData[campus] = {};
    if (!schoolData[campus][section]) schoolData[campus][section] = [];
    const targetKey = normalizeTeacherLookupKey(name);
    if (!schoolData[campus][section].some((x) => normalizeTeacherLookupKey(x) === targetKey)) {
      schoolData[campus][section].push(name);
    }
  }

  for (const campus of Object.keys(schoolData)) {
    for (const sec of Object.keys(schoolData[campus])) {
      schoolData[campus][sec].sort((a, b) => a.localeCompare(b));
    }
  }

  return NextResponse.json({
    schoolData,
    observerGroups: APP_B_OBSERVER_GROUPS,
    observerTitles: APP_B_OBSERVER_TITLES,
    currentUser: {
      name: auth.user.name,
      email: auth.user.email,
      role: auth.user.role,
      campusScope: auth.user.campusScope || "",
      defaultObserverTitle: inferObserverTitle(auth.user.name, auth.user.role),
      isHod: auth.user.role === "HOD",
      readOnlyPreview: Boolean(auth.user.realRole && auth.user.realRole !== auth.user.role),
    },
  });
}
