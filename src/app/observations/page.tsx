import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getEnv } from "@/lib/env";
import { getSessionUser } from "@/lib/auth/session";
import { getUserPermissions } from "@/lib/auth/permissions";
import { isSchoolLeaderRole } from "@/lib/settings/defaults";
import { AppShell } from "@/components/app-shell";
import { ObservationsWorkspace } from "@/components/observations-workspace";
import { SkeletonCard } from "@/components/ui/feedback";

export const dynamic = "force-dynamic";

export default async function ObservationsPage() {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user) redirect("/");

  const perms = await getUserPermissions(env.DB, user);
  const canObserve =
    user.role === "HOD" ||
    (user.role !== "Data Analyst" &&
      (perms.has("lesson.observation") ||
        perms.has("all.observations") ||
        user.role === "Education Manager"));

  const canCreate = user.role === "HOD" || perms.has("lesson.observation");

  return (
    <AppShell user={user} perms={Array.from(perms)}>
      {canObserve ? (
        <Suspense fallback={<SkeletonCard rows={6} />}>
          <ObservationsWorkspace
            canCreate={canCreate}
            canDelete={user.role === "HOD"}
            isHod={user.role === "HOD"}
            defaultToForm={isSchoolLeaderRole(user.role)}
            isCampusLeader={isSchoolLeaderRole(user.role)}
          />
        </Suspense>
      ) : (
        <div className="rounded-2xl border border-[#F1B7B1] bg-[#FDECEA] p-6 text-sm text-[#B42318] flex items-center gap-3">
          <ShieldAlert className="h-5 w-5 shrink-0" strokeWidth={1.75} />
          <span>Your role does not include access to Lesson Observations.</span>
        </div>
      )}
    </AppShell>
  );
}
