import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getEnv } from "@/lib/env";
import { getSessionUser } from "@/lib/auth/session";
import { getUserPermissions } from "@/lib/auth/permissions";
import { isSchoolLeaderRole } from "@/lib/settings/defaults";
import { AppShell } from "@/components/app-shell";
import { TeachersWorkspace } from "@/components/teachers-workspace";
import { CampusTeacherReview } from "@/components/campus-teacher-review";

export const dynamic = "force-dynamic";

export default async function TeachersPage() {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user) redirect("/");

  const perms = await getUserPermissions(env.DB, user);

  return (
    <AppShell user={user} perms={Array.from(perms)}>
      {perms.has("teachers") || user.role === "HOD" ? (
        isSchoolLeaderRole(user.role) ? (
          <CampusTeacherReview />
        ) : (
          <TeachersWorkspace />
        )
      ) : (
        <div className="rounded-2xl border border-[#F1B7B1] bg-[#FDECEA] p-6 text-sm text-[#B42318] flex items-center gap-3">
          <ShieldAlert className="h-5 w-5 shrink-0" strokeWidth={1.75} />
          <span>Your role does not have permission to view the Teacher Roster.</span>
        </div>
      )}
    </AppShell>
  );
}
