import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getEnv } from "@/lib/env";
import { getSessionUser } from "@/lib/auth/session";
import { getUserPermissions } from "@/lib/auth/permissions";
import { AppShell } from "@/components/app-shell";
import { DailyReportsWorkspace } from "@/components/daily-reports-workspace";
import { SkeletonCard } from "@/components/ui/feedback";

export const dynamic = "force-dynamic";

export default async function DailyReportsPage() {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user) redirect("/");

  const perms = await getUserPermissions(env.DB, user);
  const canReports = perms.has("reports") || perms.has("tracker") || user.role === "HOD";

  return (
    <AppShell user={user} perms={Array.from(perms)}>
      {canReports ? (
        <Suspense fallback={<SkeletonCard rows={6} />}>
          <DailyReportsWorkspace />
        </Suspense>
      ) : (
        <div className="rounded-2xl border border-[#F1B7B1] bg-[#FDECEA] p-6 text-sm text-[#B42318] flex items-center gap-3">
          <ShieldAlert className="h-5 w-5 shrink-0" strokeWidth={1.75} />
          <span>Your account does not have permission to view Daily Reports.</span>
        </div>
      )}
    </AppShell>
  );
}
