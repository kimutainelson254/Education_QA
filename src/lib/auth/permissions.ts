import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { type UserRole } from "@/lib/settings/defaults";
import { getSettingValue } from "@/lib/settings/store";
import { getSessionUser, type SessionUser } from "./session";
import {
  computeUserPermissions,
  evaluateLastHodSafeguard,
  type PermissionMatrix,
} from "./rules";

export { computeUserPermissions, evaluateLastHodSafeguard, type PermissionMatrix };

export async function getUserPermissions(d1: D1Database, user: SessionUser): Promise<Set<string>> {
  const [rolePerms, sectionHeadPerms] = await Promise.all([
    getSettingValue(d1, "role_perms"),
    getSettingValue(d1, "section_head_perms"),
  ]);
  return computeUserPermissions(user, { rolePerms, sectionHeadPerms });
}

export async function hasPermission(
  d1: D1Database,
  user: SessionUser,
  perm: string
): Promise<boolean> {
  const perms = await getUserPermissions(d1, user);
  return perms.has(perm);
}

export async function requireAuthorizedUser(
  d1: D1Database,
  requiredPerm?: string
): Promise<{ user: SessionUser; perms: Set<string> } | { response: NextResponse }> {
  const user = await getSessionUser(d1);
  if (!user) {
    return { response: NextResponse.json({ error: "Authentication required." }, { status: 401 }) };
  }
  const perms = await getUserPermissions(d1, user);
  if (requiredPerm && !perms.has(requiredPerm)) {
    return {
      response: NextResponse.json(
        { error: "You do not have permission to perform this action." },
        { status: 403 }
      ),
    };
  }
  return { user, perms };
}

export async function checkLastHodSafeguard(
  d1: D1Database,
  targetUser: { role: string; status: string },
  nextRole: UserRole | string,
  nextStatus: string
): Promise<{ allowed: boolean; reason?: string }> {
  const db = getDb(d1);
  const activeHods = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "HOD"), eq(users.status, "Active")));

  return evaluateLastHodSafeguard({
    activeHodCount: activeHods.length,
    targetCurrentRole: targetUser.role,
    targetCurrentStatus: targetUser.status,
    nextRole,
    nextStatus,
  });
}
