import { HISTORICAL_OBSERVER_SECTIONS } from "../qa/rules.ts";

export type ObservationScopeMode = "all" | "section" | "self";

export interface ScopedMemberMatch {
  mode: ObservationScopeMode;
  sectionLabel: string | null;
  allowedNames: Set<string>;
  allowedEmails: Set<string>;
  allowedCanonicalNames: Set<string>;
}

/**
 * Resolves whose observations, charts, and compiler reports a signed-in user may view.
 * - HOD, Education Manager, Data Analyst, or anyone with `all.observations`: everyone ("all")
 * - QUASO · Section Head: self + members sharing the same section (and any `report_scope` overrides) ("section")
 * - Standard QUASO officer: self only ("self")
 */
export function resolveUserObservationScope(params: {
  user: {
    name: string;
    email: string;
    role: string;
    section?: string | null;
    sectionHead?: boolean;
  };
  perms: Set<string>;
  usersList?: Array<{
    name: string;
    email?: string | null;
    section?: string | null;
    status?: string | null;
  }>;
  invitationsList?: Array<{
    name: string;
    email?: string | null;
    section?: string | null;
    acceptedAt?: string | null;
    cancelledAt?: string | null;
  }>;
  reportScope?: Record<string, string[]>;
  aliasMap?: Map<string, string>;
}): ScopedMemberMatch {
  const { user, perms, usersList = [], invitationsList = [], reportScope = {}, aliasMap } = params;
  const canonicalFor = (rawName: string): string => {
    const clean = rawName.trim();
    if (!clean) return "";
    return (aliasMap?.get(clean.toLowerCase()) || clean).toLowerCase();
  };

  if (
    user.role === "HOD" ||
    user.role === "Education Manager" ||
    user.role === "Data Analyst" ||
    perms.has("all.observations")
  ) {
    return {
      mode: "all",
      sectionLabel: null,
      allowedNames: new Set(),
      allowedEmails: new Set(),
      allowedCanonicalNames: new Set(),
    };
  }

  const allowedNames = new Set<string>();
  const allowedEmails = new Set<string>();
  const allowedCanonicalNames = new Set<string>();

  const addMember = (name?: string | null, email?: string | null) => {
    const cleanName = (name || "").trim();
    if (cleanName) {
      allowedNames.add(cleanName.toLowerCase());
      const canon = canonicalFor(cleanName);
      if (canon) allowedCanonicalNames.add(canon);
    }
    const cleanEmail = (email || "").trim().toLowerCase();
    if (cleanEmail) allowedEmails.add(cleanEmail);
  };

  addMember(user.name, user.email);

  if (user.sectionHead) {
    const mySection = (user.section || "").trim();
    const mySectionLow = mySection.toLowerCase();
    const myNameLow = user.name.trim().toLowerCase();

    // Explicit `report_scope` overrides keyed by the section head's name
    for (const [leaderName, members] of Object.entries(reportScope)) {
      if (leaderName.trim().toLowerCase() === myNameLow && Array.isArray(members)) {
        for (const m of members) addMember(m, null);
      }
    }

    // Active/known staff in the same section
    if (mySectionLow) {
      for (const u of usersList) {
        if ((u.status || "Active") !== "Active") continue;
        if ((u.section || "").trim().toLowerCase() === mySectionLow) {
          addMember(u.name, u.email);
        }
      }
      for (const inv of invitationsList) {
        if (inv.acceptedAt || inv.cancelledAt) continue;
        if ((inv.section || "").trim().toLowerCase() === mySectionLow) {
          addMember(inv.name, inv.email);
        }
      }
      for (const [histName, histTrack] of Object.entries(HISTORICAL_OBSERVER_SECTIONS)) {
        if (histTrack.toLowerCase() === mySectionLow) {
          addMember(histName, null);
        }
      }
    }

    // Include any known aliases that resolve to an allowed canonical observer name
    if (aliasMap) {
      for (const [aliasLow, canonName] of aliasMap.entries()) {
        if (allowedCanonicalNames.has(canonName.trim().toLowerCase())) {
          allowedNames.add(aliasLow);
        }
      }
    }

    return {
      mode: "section",
      sectionLabel: mySection || `${user.name}'s section`,
      allowedNames,
      allowedEmails,
      allowedCanonicalNames,
    };
  }

  if (aliasMap) {
    for (const [aliasLow, canonName] of aliasMap.entries()) {
      if (allowedCanonicalNames.has(canonName.trim().toLowerCase())) {
        allowedNames.add(aliasLow);
      }
    }
  }

  return {
    mode: "self",
    sectionLabel: null,
    allowedNames,
    allowedEmails,
    allowedCanonicalNames,
  };
}

export function matchesScopedRecord(
  scope: ScopedMemberMatch,
  candidate: {
    name?: string | null;
    email?: string | null;
    canonicalName?: string | null;
    section?: string | null;
  },
  options: { allowSectionMatch?: boolean } = {}
): boolean {
  if (scope.mode === "all") return true;

  const emailLow = (candidate.email || "").trim().toLowerCase();
  if (emailLow && scope.allowedEmails.has(emailLow)) return true;

  const nameLow = (candidate.name || "").trim().toLowerCase();
  if (nameLow && scope.allowedNames.has(nameLow)) return true;

  const canonLow = (candidate.canonicalName || "").trim().toLowerCase();
  if (canonLow && scope.allowedCanonicalNames.has(canonLow)) return true;

  if (
    options.allowSectionMatch &&
    scope.mode === "section" &&
    scope.sectionLabel &&
    candidate.section &&
    candidate.section.trim().toLowerCase() === scope.sectionLabel.trim().toLowerCase()
  ) {
    return true;
  }

  return false;
}
