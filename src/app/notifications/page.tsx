import { redirect } from "next/navigation";
import { getEnv } from "@/lib/env";
import { getSessionUser } from "@/lib/auth/session";
import { getUserPermissions } from "@/lib/auth/permissions";
import { AppShell } from "@/components/app-shell";
import { NotificationsWorkspace } from "@/components/notifications-workspace";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user) redirect("/");

  const perms = await getUserPermissions(env.DB, user);
  const isHod = user.role === "HOD" || perms.has("tracker");

  return (
    <AppShell user={user} perms={Array.from(perms)}>
      <NotificationsWorkspace isHod={isHod} />
    </AppShell>
  );
}
