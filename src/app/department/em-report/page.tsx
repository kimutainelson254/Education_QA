import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getEnv } from "@/lib/env";
import { getSessionUser } from "@/lib/auth/session";
import { getUserPermissions } from "@/lib/auth/permissions";
import { AppShell } from "@/components/app-shell";
import { EmReportWorkspace } from "@/components/em-report-workspace";

export const dynamic = "force-dynamic";

export default async function EmReportPage() {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user) redirect("/");

  const perms = await getUserPermissions(env.DB, user);
  const canView =
    user.role === "HOD" || user.role === "Education Manager" || perms.has("compile");
  const canEdit = user.role === "HOD" || user.role === "Education Manager";

  return (
    <AppShell user={user} perms={Array.from(perms)}>
      {canView ? (
        <EmReportWorkspace canEdit={canEdit} />
      ) : (
        <div className="rounded-2xl border border-[#F1B7B1] bg-[#FDECEA] p-6 text-sm text-[#B42318] flex items-center gap-3">
          <ShieldAlert className="h-5 w-5 shrink-0" strokeWidth={1.75} />
          <span>
            Education Manager Report is restricted to the Head of QA, Education Manager, and Section Heads.
          </span>
        </div>
      )}
    </AppShell>
  );
}
