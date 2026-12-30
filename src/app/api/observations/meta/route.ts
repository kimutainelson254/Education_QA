import { NextResponse } from "next/server";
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
import { resolveAcademicYears } from "@/lib/qa/terms";

function inferObserverTitle(name: string, role: string, section?: string | null): string {
  if (role === "Principal") return "Principal";
  if (role === "Headteacher") return "Headteacher";
  if (role === "Principal / Headteacher") {
    if (section === "Principal" || section === "Headteacher") return section;
    const exactTitle = APP_B_OBSERVER_TITLES[name.trim()];
    if (exactTitle === "Principal" || exactTitle === "Headteacher") return exactTitle;
    return "Headteacher";
  }
  const exact = APP_B_OBSERVER_TITLES[name.trim()];
  if (exact) return exact;
  if (role === "HOD") return "HOD - QA";
  if (role === "QUASO") return "QA";
  if (role === "Education Manager") return "Education Manager";
  return "";
}

function exactNorm(v: string | null | undefined): string {
  return String(v || "").replace(/\s+/g, " ").trim().toLowerCase();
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
  const [{ values: settings }, allD1Teachers] = await Promise.all([
    getAllSettings(env.DB),
    db
      .select({
        name: teachers.name,
        campus: teachers.campus,
        section: teachers.section,
        status: teachers.status,
        historyText: teachers.historyText,
      })
      .from(teachers),
  ]);

  // Suppress hardcoded App B legacy names that have been renamed ([alias: ...]) or resigned in D1
  const suppressedByPlace = new Map<string, Set<string>>();
  for (const t of allD1Teachers) {
    const campus = String(t.campus || "").trim();
    const section = String(t.section || "").trim();
    if (!campus || !section) continue;
    const placeKey = `${campus}|||${section}`;
    let set = suppressedByPlace.get(placeKey);
    if (!set) {
      set = new Set<string>();
      suppressedByPlace.set(placeKey, set);
    }
    if ((t.status || "Active") !== "Active") {
      set.add(exactNorm(t.name));
    }
    const hist = String(t.historyText || "");
    const re = /\[alias:\s*([^\]]+)\]/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(hist)) !== null) {
      const aliasName = exactNorm(m[1]);
      if (aliasName) set.add(aliasName);
    }
  }

  const schoolData: Record<string, Record<string, string[]>> = {};

  for (const [campus, sections] of Object.entries(APP_B_SCHOOL_DATA)) {
    schoolData[campus] = {};
    for (const [section, list] of Object.entries(sections)) {
      const suppressed = suppressedByPlace.get(`${campus}|||${section}`);
      schoolData[campus][section] = suppressed
        ? list.filter((nm) => !suppressed.has(exactNorm(nm)))
        : [...list];
    }
  }

  for (const c of settings.campuses) {
    if (!schoolData[c.name]) schoolData[c.name] = {};
    for (const sec of c.sections) {
      if (!schoolData[c.name][sec]) schoolData[c.name][sec] = [];
    }
  }

  for (const t of allD1Teachers) {
    if ((t.status || "Active") !== "Active") continue;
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
    academicCalendar: {
      term1Start: settings.academic_calendar.term1Start,
      term1End: settings.academic_calendar.term1End,
      term2Start: settings.academic_calendar.term2Start,
      term2End: settings.academic_calendar.term2End,
      academicYears: resolveAcademicYears(settings.academic_calendar),
    },
    currentUser: {
      name: auth.user.name,
      email: auth.user.email,
      role: auth.user.role,
      section: auth.user.section || "",
      campusScope: auth.user.campusScope || "",
      defaultObserverTitle: inferObserverTitle(
        auth.user.name,
        auth.user.role,
        auth.user.section
      ),
      isHod: auth.user.role === "HOD",
      readOnlyPreview: Boolean(auth.user.realRole && auth.user.realRole !== auth.user.role),
    },
  });
}
