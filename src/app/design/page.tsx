import { redirect } from "next/navigation";
import { getEnv } from "@/lib/env";
import { getSessionUser } from "@/lib/auth/session";
import { getUserPermissions } from "@/lib/auth/permissions";
import { AppShell } from "@/components/app-shell";
import { DesignShowcase } from "@/components/design-showcase";

export const dynamic = "force-dynamic";

export default async function DesignSystemPage() {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user) redirect("/");

  const perms = await getUserPermissions(env.DB, user);

  return (
    <AppShell user={user} perms={Array.from(perms)}>
      <DesignShowcase />
    </AppShell>
  );
}
