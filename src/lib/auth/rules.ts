import { DEFAULT_ROLE_PERMS, DEFAULT_SECTION_HEAD_PERMS } from "../settings/defaults.ts";

export interface PermissionMatrix {
  rolePerms: Record<string, string[]>;
  sectionHeadPerms: string[];
}

export function computeUserPermissions(
  user: { role: string; sectionHead: boolean; status: string },
  matrix: PermissionMatrix = {
    rolePerms: DEFAULT_ROLE_PERMS,
    sectionHeadPerms: DEFAULT_SECTION_HEAD_PERMS,
  }
): Set<string> {
  if (user.status !== "Active") return new Set();
  const base =
    matrix.rolePerms[user.role] ||
    (user.role === "Principal / Headteacher" ? matrix.rolePerms.Headteacher : undefined) ||
    [];
  const merged = new Set(base);
  if (user.sectionHead) {
    for (const p of matrix.sectionHeadPerms) {
      merged.add(p);
    }
  }
  return merged;
}

/**
 * Ensures at least one active HOD remains in the organisation.
 */
export function evaluateLastHodSafeguard(params: {
  activeHodCount: number;
  targetCurrentRole: string;
  targetCurrentStatus: string;
  nextRole: string;
  nextStatus: string;
}): { allowed: boolean; reason?: string } {
  const wasActiveHod =
    params.targetCurrentRole === "HOD" && params.targetCurrentStatus === "Active";
  const staysActiveHod = params.nextRole === "HOD" && params.nextStatus === "Active";

  if (wasActiveHod && !staysActiveHod && params.activeHodCount <= 1) {
    return {
      allowed: false,
      reason: "You cannot remove, suspend, or demote the last active Head of QA.",
    };
  }
  return { allowed: true };
}
