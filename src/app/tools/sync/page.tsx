import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getEnv } from "@/lib/env";
import { getSessionUser } from "@/lib/auth/session";
import { getUserPermissions } from "@/lib/auth/permissions";
import { AppShell } from "@/components/app-shell";
import { Phase1Console } from "@/components/phase1-console";
import { BackupPanel } from "@/components/backup-panel";

export const dynamic = "force-dynamic";

export default async function SyncToolsPage() {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user) redirect("/");

  const perms = await getUserPermissions(env.DB, user);
  const permList = Array.from(perms);

  return (
    <AppShell user={user} perms={permList}>
      {user.role === "HOD" ? (
        <div className="space-y-4">
          <div>
            <h1 className="font-serif text-2xl font-bold text-[#1B1361]">
              Google Sheet Sync &amp; Diagnostics
            </h1>
            <p className="text-sm text-[#55536B]">
              Automatic 15-minute Sheet sync is turned off after cutover to the new dashboard. Manual read-only checks and database backups remain available here.
            </p>
          </div>
          <Phase1Console user={user} />
          <BackupPanel />
        </div>
      ) : (
        <div className="rounded-2xl border border-[#F1B7B1] bg-[#FDECEA] p-6 text-sm text-[#B42318] flex items-center gap-3">
          <ShieldAlert className="h-5 w-5 shrink-0" strokeWidth={1.75} />
          <span>Sheet sync diagnostics are available to the Head of QA only.</span>
        </div>
      )}
    </AppShell>
  );
}
