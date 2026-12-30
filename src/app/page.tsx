import { Suspense } from "react";
import { AlertCircle, Shield } from "lucide-react";
import { getEnv } from "@/lib/env";
import { getSessionUser, type SessionUser } from "@/lib/auth/session";
import { getUserPermissions } from "@/lib/auth/permissions";
import { isSchoolLeaderRole } from "@/lib/settings/defaults";
import { getHomeOverviewData } from "@/lib/qa/overview";
import { formatDateDMY } from "@/lib/qa/date-format";
import { AppShell } from "@/components/app-shell";
import { HomeOverview } from "@/components/home-overview";
import { SkeletonCard } from "@/components/ui/feedback";

async function OverviewStream({
  db,
  user,
  perms,
  period,
  term,
  greeting,
}: {
  db: D1Database;
  user: SessionUser;
  perms: Set<string>;
  period?: string;
  term?: string;
  greeting: string;
}) {
  const overview = await getHomeOverviewData(db, user, perms, period, term);
  const canReports = perms.has("reports") || user.role === "HOD";
  const canObserve =
    user.role === "HOD" ||
    (user.role !== "Data Analyst" &&
      (perms.has("lesson.observation") ||
        perms.has("all.observations") ||
        user.role === "Education Manager"));
  const canLessonForm = user.role === "HOD" || perms.has("lesson.observation");
  const canActions = perms.has("reports") || perms.has("tracker") || user.role === "HOD";
  const canTeachers = perms.has("teachers") || user.role === "HOD";
  const isAnalyst = user.role === "Data Analyst";
  const isCampusLeader = isSchoolLeaderRole(user.role);

  return (
    <HomeOverview
      userName={user.name}
      data={overview}
      canReports={canReports}
      canObserve={canObserve}
      canLessonForm={canLessonForm}
      canActions={canActions}
      canTeachers={canTeachers}
      isAnalyst={isAnalyst}
      isCampusLeader={isCampusLeader}
      isHod={user.role === "HOD"}
      userRole={user.role}
      greeting={greeting}
    />
  );
}

export const dynamic = "force-dynamic";

function renderAuthMessage(authError?: string, email?: string, dateStr?: string): string | null {
  if (!authError) return null;
  const safeEmail = email || "your Google account";
  switch (authError) {
    case "not_invited":
      return `This Google account (${safeEmail}) has not been invited. Ask the Head of QA to invite this address, or sign in with the account your invitation was sent to.`;
    case "access_revoked":
      return `Your access was removed${dateStr ? ` on ${formatDateDMY(dateStr)}` : ""}. Ask the Head of QA if you think this is wrong.`;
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
      return "Sign-in is blocked because GOOGLE_CLIENT_SECRET currently holds a Google Client ID instead of your GOCSPX- Client Secret. Update GOOGLE_CLIENT_SECRET with your Client Secret and try again.";
    case "token_exchange_failed":
      return `Google rejected the server token exchange${dateStr ? ` (${dateStr})` : ""}. Check that GOOGLE_CLIENT_SECRET matches the active GOCSPX- secret on your OAuth client, then try again.`;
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
  searchParams: Promise<{
    authError?: string;
    email?: string;
    date?: string;
    period?: string;
    term?: string;
  }>;
}) {
  const params = await searchParams;
  let user: Awaited<ReturnType<typeof getSessionUser>> = null;
  let perms = new Set<string>();
  let dbWarning = false;
  let env: Awaited<ReturnType<typeof getEnv>> | null = null;

  try {
    env = await getEnv();
    if (env?.DB) {
      user = await getSessionUser(env.DB);
      if (user) {
        perms = await getUserPermissions(env.DB, user);
      }
    }
  } catch {
    dbWarning = true;
  }

  const authMessage = renderAuthMessage(params.authError, params.email, params.date);
  const isStagingEnv = Boolean(env?.APP_BASE_URL?.includes("-staging"));
  const eatHour = (new Date().getUTCHours() + 3) % 24;
  const greeting =
    eatHour >= 5 && eatHour < 12
      ? "Good morning"
      : eatHour >= 12 && eatHour < 17
        ? "Good afternoon"
        : "Good evening";

  if (user && env?.DB) {
    return (
      <AppShell user={user} perms={Array.from(perms)}>
        <Suspense
          fallback={
            <div className="space-y-4">
              <SkeletonCard rows={3} />
              <div className="grid gap-4 lg:grid-cols-2">
                <SkeletonCard rows={4} />
                <SkeletonCard rows={4} />
              </div>
            </div>
          }
        >
          <OverviewStream
            db={env.DB}
            user={user}
            perms={perms}
            period={params.period}
            term={params.term}
            greeting={greeting}
          />
        </Suspense>
      </AppShell>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-[#1B1361] text-white border-b-4 border-[#C9A227]">
        <div className="mx-auto max-w-5xl px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/icons/elm-crest.png"
              alt="ELM International Schools"
              className="h-9 w-auto rounded bg-white p-1"
            />
            <div>
              <h1 className="font-serif text-lg font-bold tracking-tight">
                ELM QA Dashboard
              </h1>
              <p className="text-xs text-[#CFCBF2]">
                Quality Assurance and Standards Department
              </p>
            </div>
          </div>
          <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#C9A227]">
            {isStagingEnv ? "Staging" : "Production"}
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
              Private workspace for Quality Assurance staff, Section Heads, Principals, Headteachers, and the Education Manager at ELM International Schools.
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
