import type {
  AcademicCalendarInput,
  AcademicSemesterConfig,
  AcademicYearConfig,
} from "./rules";

export type { AcademicSemesterConfig, AcademicYearConfig };

export interface TermFilterOption {
  id: string;
  kind: "semester" | "year" | "all";
  label: string;
  shortLabel: string;
  yearLabel: string;
  semesterName: string | null;
  from: string | null;
  to: string | null;
  isCurrent: boolean;
}

export interface AcademicTermCatalog {
  years: AcademicYearConfig[];
  activeYear: AcademicYearConfig | null;
  activeSemester: { year: AcademicYearConfig; semester: AcademicSemesterConfig } | null;
  defaultTermId: string;
  options: TermFilterOption[];
}

export interface ResolvedTermSelection {
  selectedId: string;
  kind: "semester" | "year" | "all";
  label: string;
  shortLabel: string;
  yearLabel: string | null;
  from: string | null;
  to: string | null;
  yearSemesters: Array<{
    id: string;
    name: string;
    start: string;
    end: string;
    yearLabel: string;
  }>;
  previousTerm: {
    id: string;
    label: string;
    from: string;
    to: string;
  } | null;
}

function isIso(v: string | undefined | null): v is string {
  return Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()));
}

function slugify(v: string): string {
  return v
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Infers a standard school academic year label such as "2026/2027" from semester dates.
 */
export function inferAcademicYearLabel(
  startIso?: string | null,
  endIso?: string | null
): string {
  const sYear = isIso(startIso) ? Number(startIso.slice(0, 4)) : NaN;
  const sMonth = isIso(startIso) ? Number(startIso.slice(5, 7)) : NaN;
  const eYear = isIso(endIso) ? Number(endIso.slice(0, 4)) : NaN;

  if (Number.isFinite(sYear) && Number.isFinite(eYear)) {
    if (eYear > sYear) return `${sYear}/${eYear}`;
    if (Number.isFinite(sMonth) && sMonth >= 7) return `${sYear}/${sYear + 1}`;
    return `${sYear}`;
  }
  if (Number.isFinite(sYear)) {
    return Number.isFinite(sMonth) && sMonth >= 7 ? `${sYear}/${sYear + 1}` : `${sYear}`;
  }
  if (Number.isFinite(eYear)) {
    return `${eYear - 1}/${eYear}`;
  }
  return "Academic Year";
}

/**
 * Returns normalized academic years from `academic_calendar`.
 * Automatically synthesizes the current year from legacy `term1*` / `term2*` fields
 * when `academicYears` has not been explicitly saved yet.
 */
export function resolveAcademicYears(calendar?: AcademicCalendarInput | null): AcademicYearConfig[] {
  const explicit = (calendar?.academicYears || [])
    .map((y) => {
      const label = (y.label || "").trim();
      const sems = (y.semesters || [])
        .filter((s) => (s.name || "").trim() && (isIso(s.start) || isIso(s.end)))
        .map((s, idx) => {
          const name = s.name.trim();
          const start = (s.start || "").trim();
          const end = (s.end || "").trim();
          return {
            id: (s.id || `${slugify(label || "year")}:${slugify(name || `s${idx + 1}`)}`).trim(),
            name,
            start,
            end,
          };
        })
        .sort((a, b) => (a.start || a.end).localeCompare(b.start || b.end));
      return {
        id: (y.id || slugify(label || "year")).trim(),
        label: label || inferAcademicYearLabel(sems[0]?.start, sems[sems.length - 1]?.end),
        semesters: sems,
      };
    })
    .filter((y) => y.semesters.length > 0);

  if (explicit.length > 0) {
    return explicit.sort((a, b) => {
      const aStart = a.semesters[0]?.start || a.label;
      const bStart = b.semesters[0]?.start || b.label;
      return bStart.localeCompare(aStart);
    });
  }

  const t1s = (calendar?.term1Start || "").trim();
  const t1e = (calendar?.term1End || "").trim();
  const t2s = (calendar?.term2Start || "").trim();
  const t2e = (calendar?.term2End || "").trim();

  const legacySemesters: AcademicSemesterConfig[] = [];
  if (isIso(t1s) || isIso(t1e)) {
    legacySemesters.push({
      id: "legacy:s1",
      name: "Semester 1",
      start: t1s,
      end: t1e,
    });
  }
  if (isIso(t2s) || isIso(t2e)) {
    legacySemesters.push({
      id: "legacy:s2",
      name: "Semester 2",
      start: t2s,
      end: t2e,
    });
  }

  if (legacySemesters.length === 0) return [];

  const label = inferAcademicYearLabel(t1s || t2s, t2e || t1e);
  const id = slugify(label) || "current-year";
  return [
    {
      id,
      label,
      semesters: legacySemesters.map((s, idx) => ({
        ...s,
        id: `${id}:s${idx + 1}`,
      })),
    },
  ];
}

/**
 * Keeps legacy `term1Start`..`term2End` synchronized with the primary/active academic year
 * so existing callers (`/api/v1/academic-calendar`, tests, closure checks) remain compatible.
 */
export function syncLegacyTermFields(
  academicYears: AcademicYearConfig[],
  todayIso: string,
  fallback?: {
    term1Start?: string;
    term1End?: string;
    term2Start?: string;
    term2End?: string;
  }
): {
  term1Start: string;
  term1End: string;
  term2Start: string;
  term2End: string;
} {
  const catalog = buildAcademicTermCatalog({ academicYears }, todayIso);
  const targetYear = catalog.activeYear || catalog.years[0];
  if (!targetYear || targetYear.semesters.length === 0) {
    return {
      term1Start: fallback?.term1Start || "",
      term1End: fallback?.term1End || "",
      term2Start: fallback?.term2Start || "",
      term2End: fallback?.term2End || "",
    };
  }
  const s1 = targetYear.semesters[0];
  const s2 = targetYear.semesters[1];
  return {
    term1Start: s1?.start || "",
    term1End: s1?.end || "",
    term2Start: s2?.start || "",
    term2End: s2?.end || "",
  };
}

/**
 * Builds the full term catalog (current semester, past semesters, academic years, and All Time).
 */
export function buildAcademicTermCatalog(
  calendar: AcademicCalendarInput | null | undefined,
  todayIso: string
): AcademicTermCatalog {
  const years = resolveAcademicYears(calendar);
  const allSems: Array<{ year: AcademicYearConfig; semester: AcademicSemesterConfig }> = [];

  for (const year of years) {
    for (const semester of year.semesters) {
      allSems.push({ year, semester });
    }
  }

  // Chronological order ascending for active/previous detection
  const chronoSems = [...allSems].sort((a, b) =>
    (a.semester.start || a.semester.end).localeCompare(b.semester.start || b.semester.end)
  );

  const pinnedId = (calendar?.activeTermId || "").trim();
  const pinnedMatch =
    pinnedId && pinnedId !== "auto"
      ? chronoSems.find((x) => `semester:${x.semester.id}` === pinnedId || x.semester.id === pinnedId)
      : undefined;

  const insideToday = chronoSems.find(({ semester }) => {
    const afterStart = !semester.start || todayIso >= semester.start;
    const beforeEnd = !semester.end || todayIso <= semester.end;
    return afterStart && beforeEnd;
  });

  // Once a semester ends, advance automatically to the upcoming semester so watch lists
  // and coverage start clean instead of carrying over last semester's backlog.
  const upcomingSem = chronoSems.find(
    ({ semester }) => semester.end && semester.end >= todayIso
  );
  const startedSems = chronoSems.filter(
    ({ semester }) => semester.start && semester.start <= todayIso
  );
  const latestStarted = startedSems[startedSems.length - 1];
  const activeSemester =
    pinnedMatch || insideToday || upcomingSem || latestStarted || chronoSems[0] || null;
  const activeYear = activeSemester?.year || years[0] || null;

  const semesterOptions: TermFilterOption[] = [...chronoSems]
    .reverse()
    .map(({ year, semester }) => {
      const id = `semester:${semester.id}`;
      const isCurrent = activeSemester?.semester.id === semester.id;
      return {
        id,
        kind: "semester" as const,
        label: `${semester.name} (${year.label})`,
        shortLabel: `${year.label} · ${semester.name}`,
        yearLabel: year.label,
        semesterName: semester.name,
        from: semester.start || null,
        to: semester.end || null,
        isCurrent,
      };
    });

  const yearOptions: TermFilterOption[] = years.map((year) => {
    const starts = year.semesters.map((s) => s.start).filter(isIso).sort();
    const ends = year.semesters.map((s) => s.end).filter(isIso).sort();
    return {
      id: `year:${year.id}`,
      kind: "year" as const,
      label: `Full Year ${year.label}`,
      shortLabel: `Full Year ${year.label}`,
      yearLabel: year.label,
      semesterName: null,
      from: starts[0] || null,
      to: ends[ends.length - 1] || null,
      isCurrent: false,
    };
  });

  const allOption: TermFilterOption = {
    id: "all",
    kind: "all",
    label: years.length > 0 ? "All academic years" : "All records",
    shortLabel: "All time",
    yearLabel: "All",
    semesterName: null,
    from: null,
    to: null,
    isCurrent: false,
  };

  const defaultTermId = activeSemester ? `semester:${activeSemester.semester.id}` : "all";

  return {
    years,
    activeYear,
    activeSemester,
    defaultTermId,
    options: [...semesterOptions, ...yearOptions, allOption],
  };
}

/**
 * Resolves a requested term parameter (`current`, `semester:...`, `year:...`, or `all`)
 * into concrete ISO date bounds plus any sibling semesters for side-by-side comparison.
 */
export function resolveTermSelection(
  catalog: AcademicTermCatalog,
  requestedTermId?: string | null
): ResolvedTermSelection {
  const req = (requestedTermId || "").trim();
  const effectiveId = !req || req === "current" ? catalog.defaultTermId : req;
  const opt =
    catalog.options.find((o) => o.id === effectiveId) ||
    catalog.options.find((o) => o.id === catalog.defaultTermId) ||
    catalog.options[catalog.options.length - 1];

  const chronoSems = [...catalog.years]
    .reverse()
    .flatMap((y) =>
      y.semesters.map((s) => ({
        id: `semester:${s.id}`,
        name: s.name,
        start: s.start,
        end: s.end,
        yearId: y.id,
        yearLabel: y.label,
      }))
    );

  let previousTerm: ResolvedTermSelection["previousTerm"] = null;
  if (opt.kind === "semester") {
    const idx = chronoSems.findIndex((s) => s.id === opt.id);
    if (idx > 0) {
      const prev = chronoSems[idx - 1];
      if (prev.start && prev.end) {
        previousTerm = {
          id: prev.id,
          label: `${prev.name} (${prev.yearLabel})`,
          from: prev.start,
          to: prev.end,
        };
      }
    }
  } else if (opt.kind === "year") {
    const yearIdx = catalog.years.findIndex((y) => `year:${y.id}` === opt.id);
    if (yearIdx >= 0 && yearIdx + 1 < catalog.years.length) {
      const prevYear = catalog.years[yearIdx + 1];
      const starts = prevYear.semesters.map((s) => s.start).filter(isIso).sort();
      const ends = prevYear.semesters.map((s) => s.end).filter(isIso).sort();
      if (starts[0] && ends[ends.length - 1]) {
        previousTerm = {
          id: `year:${prevYear.id}`,
          label: `Full Year ${prevYear.label}`,
          from: starts[0],
          to: ends[ends.length - 1],
        };
      }
    }
  }

  const targetYear =
    opt.kind === "year"
      ? catalog.years.find((y) => `year:${y.id}` === opt.id) || catalog.activeYear
      : opt.kind === "semester"
        ? catalog.years.find((y) => y.semesters.some((s) => `semester:${s.id}` === opt.id)) ||
          catalog.activeYear
        : catalog.activeYear;

  const yearSemesters = targetYear
    ? targetYear.semesters.map((s) => ({
        id: `semester:${s.id}`,
        name: s.name,
        start: s.start,
        end: s.end,
        yearLabel: targetYear.label,
      }))
    : [];

  return {
    selectedId: opt.id,
    kind: opt.kind,
    label: opt.label,
    shortLabel: opt.shortLabel,
    yearLabel: opt.kind === "all" ? null : opt.yearLabel,
    from: opt.from,
    to: opt.to,
    yearSemesters,
    previousTerm,
  };
}

/**
 * Formats an academic-year + semester heading for observation rubrics & reports
 * (e.g. "2026/2027 · Semester 2"), falling back to calendar year when unconfigured.
 */
export function resolveAcademicLabelForDate(
  calendar: AcademicCalendarInput | null | undefined,
  isoDate: string
): string {
  const cleanDate = (isoDate || "").trim();
  const fallbackYear = /^\d{4}/.test(cleanDate) ? cleanDate.slice(0, 4) : "";
  const years = resolveAcademicYears(calendar);
  if (years.length === 0 || !isIso(cleanDate)) return fallbackYear;

  for (const year of years) {
    for (const sem of year.semesters) {
      const afterStart = !sem.start || cleanDate >= sem.start;
      const beforeEnd = !sem.end || cleanDate <= sem.end;
      if (afterStart && beforeEnd) {
        return `${year.label} · ${sem.name}`;
      }
    }
  }

  for (const year of years) {
    const starts = year.semesters.map((s) => s.start).filter(isIso).sort();
    const ends = year.semesters.map((s) => s.end).filter(isIso).sort();
    if (starts[0] && ends[ends.length - 1] && cleanDate >= starts[0] && cleanDate <= ends[ends.length - 1]) {
      return year.label;
    }
  }

  return fallbackYear;
}
