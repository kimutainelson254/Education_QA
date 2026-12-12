import Link from "next/link";
import { AlertCircle, FileText, Settings, Shield, Users } from "lucide-react";
import { getEnv } from "@/lib/env";
import { getSessionUser } from "@/lib/auth/session";
import { getUserPermissions } from "@/lib/auth/permissions";
import { AppShell } from "@/components/app-shell";
import { Phase1Console } from "@/components/phase1-console";

export const dynamic = "force-dynamic";

function renderAuthMessage(authError?: string, email?: string, dateStr?: string): string | null {
  if (!authError) return null;
  const safeEmail = email || "your Google account";
  switch (authError) {
    case "not_invited":
      return `This Google account (${safeEmail}) has not been invited. Ask the Head of QA to invite this address, or sign in with the account your invitation was sent to.`;
    case "access_revoked":
      return `Your access was removed${dateStr ? ` on ${dateStr}` : ""}. Ask the Head of QA if you think this is wrong.`;
    case "access_suspended":
      return `Your account (${safeEmail}) is currently suspended. Contact the Head of QA.`;
    case "invite_expired":
      return `Your invitation for ${safeEmail} has expired. Ask the Head of QA to resend it.`;
    case "email_unverified":
      return `Google has not verified ${safeEmail}. Please use a verified Google account.`;
    case "rate_limited":
      return "Too many sign-in attempts. Please wait a minute and try again.";
    case "missing_google_config":
      return "Google sign-in secrets are not configured yet. Ask the owner to set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.";
    case "client_secret_swapped":
      return "Sign-in is blocked because GOOGLE_CLIENT_SECRET currently holds a Google Client ID instead of your GOCSPX- Client Secret. Run npx wrangler secret put GOOGLE_CLIENT_SECRET --env staging with your Client Secret and try again.";
    case "token_exchange_failed":
      return `Google rejected the server token exchange${dateStr ? ` (${dateStr})` : ""}. Check that GOOGLE_CLIENT_SECRET on staging matches the active GOCSPX- secret on your OAuth client, then try again.`;
    case "id_token_verify_failed":
      return "Google returned a sign-in token, but verification did not pass. Please try again; if it repeats, inspect Cloudflare Workers logs.";
    case "state_mismatch":
      return "Your sign-in session check expired or browser cookies were blocked during redirect. Reload this page and click Sign in with Google again.";
    case "google_cancelled":
      return "Google sign-in was cancelled or denied before completion. Click Sign in with Google to try again.";
    default:
      return "Sign-in was cancelled or could not be completed. Please try again.";
  }
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ authError?: string; email?: string; date?: string }>;
}) {
  const params = await searchParams;
  let user: Awaited<ReturnType<typeof getSessionUser>> = null;
  let perms: string[] = [];
  let dbWarning = false;

  try {
    const env = await getEnv();
    if (env?.DB) {
      user = await getSessionUser(env.DB);
      if (user) {
        perms = Array.from(await getUserPermissions(env.DB, user));
      }
    }
  } catch {
    dbWarning = true;
  }

  const authMessage = renderAuthMessage(params.authError, params.email, params.date);
  const permSet = new Set(perms);

  if (user) {
    return (
      <AppShell user={user} perms={perms}>
        <div className="space-y-6">
          {permSet.has("people.manage") || permSet.has("audit.view") ? (
            <section className="grid gap-4 sm:grid-cols-3">
              {permSet.has("people.manage") ? (
                <Link
                  href="/people"
                  className="rounded-2xl border border-[#E2E1EC] bg-white p-5 shadow-sm hover:border-[#1B1361] transition-colors flex items-start gap-3"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEEDF7] text-[#1B1361]">
                    <Users className="h-5 w-5" strokeWidth={1.75} />
                  </div>
                  <div>
                    <h2 className="font-serif text-base font-bold text-[#1B1361]">
                      People &amp; access
                    </h2>
                    <p className="text-xs text-[#55536B] mt-1">
                      Invite staff, edit roles and scopes, suspend or revoke accounts.
                    </p>
                  </div>
                </Link>
              ) : null}

              {permSet.has("settings.manage") || permSet.has("people.manage") ? (
                <Link
                  href="/settings"
                  className="rounded-2xl border border-[#E2E1EC] bg-white p-5 shadow-sm hover:border-[#1B1361] transition-colors flex items-start gap-3"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEEDF7] text-[#1B1361]">
                    <Settings className="h-5 w-5" strokeWidth={1.75} />
                  </div>
                  <div>
                    <h2 className="font-serif text-base font-bold text-[#1B1361]">
                      Workspace settings
                    </h2>
                    <p className="text-xs text-[#55536B] mt-1">
                      Thresholds, campuses, New Hargeisa heads, scopes, and permissions.
                    </p>
                  </div>
                </Link>
              ) : null}

              {permSet.has("audit.view") ? (
                <Link
                  href="/audit"
                  className="rounded-2xl border border-[#E2E1EC] bg-white p-5 shadow-sm hover:border-[#1B1361] transition-colors flex items-start gap-3"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEEDF7] text-[#1B1361]">
                    <FileText className="h-5 w-5" strokeWidth={1.75} />
                  </div>
                  <div>
                    <h2 className="font-serif text-base font-bold text-[#1B1361]">
                      Audit log
                    </h2>
                    <p className="text-xs text-[#55536B] mt-1">
                      Review sign-ins, blocked attempts, role edits, and settings history.
                    </p>
                  </div>
                </Link>
              ) : null}
            </section>
          ) : null}

          <Phase1Console user={user} />
        </div>
      </AppShell>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-[#1B1361] text-white border-b-4 border-[#C9A227]">
        <div className="mx-auto max-w-5xl px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="https://apps.elmischools.com/assets/elm-logo.png"
              alt="ELM International Schools"
              className="h-9 w-auto rounded bg-white p-1"
            />
            <div>
              <h1 className="font-serif text-lg font-bold tracking-tight">
                ELM QA Dashboard
              </h1>
              <p className="text-xs text-[#CFCBF2]">
                Quality Assurance &amp; Standards Office
              </p>
            </div>
          </div>
          <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#C9A227]">
            Staging
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <div className="mx-auto max-w-md rounded-2xl border border-[#E2E1EC] bg-white p-8 shadow-sm space-y-5 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEEDF7] text-[#1B1361]">
            <Shield className="h-6 w-6" strokeWidth={1.75} />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-serif text-2xl font-bold text-[#1B1361]">
              Sign in to QUASO
            </h2>
            <p className="text-sm text-[#55536B]">
              Private workspace for Quality Assurance staff, Section Heads, and the Education Manager at ELM International Schools.
            </p>
          </div>

          {authMessage ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-[#F1B7B1] bg-[#FDECEA] p-3.5 text-left text-sm text-[#B42318]"
            >
              <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>{authMessage}</span>
            </div>
          ) : null}

          {dbWarning ? (
            <div className="rounded-xl border border-[#F3D9A6] bg-[#FDF3E1] p-3 text-xs text-[#8A5300]">
              Database bindings are initialising. Apply D1 migrations before signing in.
            </div>
          ) : null}

          <a
            href="/api/auth/google"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1B1361] px-5 py-3 text-sm font-semibold text-white hover:opacity-95 transition-opacity"
          >
            Sign in with Google
          </a>

          <p className="text-xs text-[#55536B]">
            Access is by invitation from the Head of QA only.
          </p>
        </div>
      </main>
    </div>
  );
}
