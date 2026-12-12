import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getEnv } from "@/lib/env";
import { getSessionUser } from "@/lib/auth/session";
import { getUserPermissions } from "@/lib/auth/permissions";
import { AppShell } from "@/components/app-shell";
import { AuditViewer } from "@/components/audit-viewer";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user) redirect("/");

  const perms = await getUserPermissions(env.DB, user);
  const permList = Array.from(perms);

  return (
    <AppShell user={user} perms={permList}>
      {perms.has("audit.view") ? (
        <AuditViewer />
      ) : (
        <div className="rounded-2xl border border-[#F1B7B1] bg-[#FDECEA] p-6 text-sm text-[#B42318] flex items-center gap-3">
          <ShieldAlert className="h-5 w-5 shrink-0" strokeWidth={1.75} />
          <span>
            You do not have permission to read the audit log. Contact the Head of QA.
          </span>
        </div>
      )}
    </AppShell>
  );
}
