import {
  APP_B_SCHOOL_DATA,
  normalizeTeacherLookupKey,
  validateTwoPartTeacherName,
} from "./app-b-rubrics";
import { isSchoolLeaderRole } from "../settings/defaults";
import {
  HISTORICAL_OBSERVER_SECTIONS,
  normalizeTeachingTrack,
  resolveObservedTeacherTrack,
  type TeachingTrack,
} from "./rules";

export interface UnifiedTeacherRow {
  id: string;
  name: string;
  normalizedName: string;
  campus: string;
  section: string;
  status: "Active" | "Left";
  source: "D1" | "Legacy";
  /** Explicit override persisted in D1 `teachers.medium` */
  explicitTrack: TeachingTrack | null;
  /** Inferred from historical observations */
  inferredTrack: TeachingTrack | null;
  /** Effective track: explicit override if set, otherwise past-observation inference */
  track: TeachingTrack | null;
  trackSource: "Manual" | "Auto" | "Unassigned";
  observedSubjectsSummary: string;
  needsTwoNameCleanup: boolean;
  twoNameHint: string | null;
  observationsCount: number;
  latestDate: string | null;
  dateAdded: string | null;
  dateLeft: string | null;
}

function exactNorm(v: string | null | undefined): string {
  return String(v || "").replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * Unifies D1 `teachers` rows + hardcoded App B legacy roster (suppressing Left
 * and `[alias: ...]` entries), and resolves every teacher's teaching track
 * (`English`, `Arabic`, or `Somali`) using explicit edits first and past
 * observations second.
 */
export function buildUnifiedTeacherRoster(params: {
  d1Teachers: Array<{
    id: string;
    name: string;
    normalizedName: string;
    campus: string | null;
    section: string | null;
    medium?: string | null;
    status: string | null;
    dateAdded: string | null;
    dateLeft: string | null;
    historyText?: string | null;
  }>;
  allObservations: Array<{
    teacherName: string | null;
    subject?: string | null;
    lessonTitle?: string | null;
    observerName?: string | null;
    observerTitle?: string | null;
    observedDate?: string | null;
  }>;
  usersList?: Array<{ name: string; section?: string | null; role?: string | null }>;
}): UnifiedTeacherRow[] {
  const { d1Teachers, allObservations, usersList = [] } = params;

  const observerSectionByName = new Map<string, string>(
    Object.entries(HISTORICAL_OBSERVER_SECTIONS)
  );
  for (const u of usersList) {
    const cleanName = exactNorm(u.name);
    if (!cleanName) continue;
    const trk = normalizeTeachingTrack(u.section);
    if (trk) observerSectionByName.set(cleanName, trk);
    else if (isSchoolLeaderRole(u.role)) observerSectionByName.set(cleanName, "English");
  }

  // Group past observations by normalized teacher lookup key
  const obsByTeacherKey = new Map<
    string,
    Array<{
      subject?: string | null;
      lessonTitle?: string | null;
      observerName?: string | null;
      observerTitle?: string | null;
      observedDate?: string | null;
    }>
  >();
  for (const o of allObservations) {
    const k = normalizeTeacherLookupKey(o.teacherName || "");
    if (!k) continue;
    const arr = obsByTeacherKey.get(k);
    if (arr) arr.push(o);
    else obsByTeacherKey.set(k, [o]);
  }

  // Track aliases & D1 records per campus+section for deduplicating legacy roster
  const suppressedAliasesByPlace = new Map<string, Set<string>>();
  const d1KeyMap = new Map<string, typeof d1Teachers[number]>();

  for (const t of d1Teachers) {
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

  const unified: UnifiedTeacherRow[] = [];
  const seenKeys = new Set<string>();

  const buildRow = (base: {
    id: string;
    name: string;
    campus: string;
    section: string;
    medium?: string | null;
    status: "Active" | "Left";
    source: "D1" | "Legacy";
    dateAdded: string | null;
    dateLeft: string | null;
  }) => {
    const dedupe = `${base.campus.toLowerCase()}|||${base.section.toLowerCase()}|||${exactNorm(base.name)}`;
    if (seenKeys.has(dedupe)) return;
    seenKeys.add(dedupe);

    const lookupKey = normalizeTeacherLookupKey(base.name);
    const teacherObs = obsByTeacherKey.get(lookupKey) || [];
    let latestDate = "";
    for (const o of teacherObs) {
      if (o.observedDate && o.observedDate > latestDate) latestDate = o.observedDate;
    }

    const explicitTrack = normalizeTeachingTrack(base.medium);
    const { track: inferredTrack, subjectsSample } = resolveObservedTeacherTrack(
      teacherObs,
      observerSectionByName
    );
    const track = explicitTrack ?? inferredTrack;
    const trackSource: "Manual" | "Auto" | "Unassigned" = explicitTrack
      ? "Manual"
      : inferredTrack
        ? "Auto"
        : "Unassigned";

    const nameCheck = validateTwoPartTeacherName(base.name);

    unified.push({
      id: base.id,
      name: base.name,
      normalizedName: exactNorm(base.name),
      campus: base.campus,
      section: base.section,
      status: base.status,
      source: base.source,
      explicitTrack,
      inferredTrack,
      track,
      trackSource,
      observedSubjectsSummary: subjectsSample.join(", "),
      needsTwoNameCleanup: !nameCheck.valid,
      twoNameHint: nameCheck.valid ? null : nameCheck.message || "Update to full two-part name",
      observationsCount: teacherObs.length,
      latestDate: latestDate || null,
      dateAdded: base.dateAdded,
      dateLeft: base.dateLeft,
    });
  };

  for (const t of d1Teachers) {
    const name = String(t.name || "").replace(/\s+/g, " ").trim();
    if (!name) continue;
    buildRow({
      id: t.id,
      name,
      campus: String(t.campus || "").trim() || "Campus not set",
      section: String(t.section || "").trim() || "—",
      medium: t.medium ?? null,
      status: t.status === "Left" ? "Left" : "Active",
      source: "D1",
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
        buildRow({
          id: `legacy:${campus}:${section}:${clean}`,
          name: clean,
          campus,
          section,
          medium: null,
          status: "Active",
          source: "Legacy",
          dateAdded: null,
          dateLeft: null,
        });
      }
    }
  }

  return unified;
}
