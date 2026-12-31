import { Suspense } from "react";
import { AlertCircle, CheckCircle2, Clock, Mail, ShieldCheck } from "lucide-react";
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
    <div className="min-h-screen bg-[#F6F7FB] flex items-center justify-center p-4 sm:p-8">
      <main className="w-full max-w-5xl">
        <div className="grid md:grid-cols-[1fr_1.04fr] overflow-hidden rounded-[26px] border border-[#DEC677] bg-white shadow-[0_24px_60px_rgba(27,19,97,0.10)]">
          {/* Left Navy Brand Panel */}
          <section className="bg-gradient-to-br from-[#1E166D] to-[#140F50] text-white p-8 sm:p-10 flex flex-col justify-between gap-8">
            <div>
              <div className="flex items-start gap-4">
                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-white p-2 shadow-lg">
                  <img
                    src="/icons/elm-crest.png"
                    alt="ELM International Schools"
                    width={64}
                    height={64}
                    className="h-16 w-16 object-contain"
                  />
                </div>
              </div>

              <div className="mt-6 space-y-2">
                <h1 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight leading-tight text-white">
                  ELM International Schools
                </h1>
                <p className="text-xs font-bold uppercase tracking-[0.09em] text-[#E2B93B]">
                  Passion for Knowledge
                </p>
                <p className="pt-2 text-sm sm:text-base font-medium leading-relaxed text-[#D7D4F2]">
                  Quality Assurance and Standards Department
                  <br />
                  Operations &amp; Analytics Dashboard
                </p>
              </div>

              <ul className="mt-7 space-y-4 text-sm leading-relaxed text-[#ECEAF9]">
                <li className="flex items-start gap-3">
                  <Clock className="h-4.5 w-4.5 shrink-0 text-[#9EE052] mt-0.5" strokeWidth={2} aria-hidden="true" />
                  <span>
                    Live lesson observations, scores and verified rubric PDFs across every campus and section.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-[#9EE052] mt-0.5" strokeWidth={2} aria-hidden="true" />
                  <span>
                    Daily, weekly and monthly reporting with offline draft safety and holiday-aware targets.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <ShieldCheck className="h-4.5 w-4.5 shrink-0 text-[#9EE052] mt-0.5" strokeWidth={2} aria-hidden="true" />
                  <span>
                    Tailored workspace for Quality Assurance staff, Section Heads, Principals, Headteachers and Education Manager.
                  </span>
                </li>
              </ul>
            </div>

            <div className="pt-5 border-t border-white/15 flex items-center gap-2 text-xs font-medium text-[#E2B93B]">
              <Mail className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <a href="mailto:info@elmschools.com" className="hover:underline">
                info@elmschools.com
              </a>
            </div>
          </section>

          {/* Right Sign-in Panel */}
          <section className="bg-white p-8 sm:p-12 flex flex-col justify-center gap-6">
            <div className="space-y-1.5">
              <h2 className="text-2xl font-bold tracking-tight text-[#1B1361] leading-snug">
                Quality Assurance and Standards Department
              </h2>
              <p className="text-sm font-medium text-[#55536B]">
                Operations &amp; Analytics Dashboard
              </p>
            </div>

            {authMessage ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-[#F1B7B1] bg-[#FDECEA] p-3.5 text-left text-sm text-[#B42318]"
              >
                <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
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
              className="inline-flex w-full items-center justify-center gap-3 rounded-xl bg-[#8CC63F] px-5 py-3.5 text-base font-bold text-[#132206] shadow-[0_8px_20px_rgba(140,198,63,0.28)] hover:bg-[#80B836] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B1361] transition-colors"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M21.8 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.5c-.2 1.2-1 2.3-2 3v2.5h3.2c1.9-1.8 3.1-4.4 3.1-7.3z" fill="#132206" />
                <path d="M12 22c2.7 0 5-.9 6.7-2.5l-3.2-2.5c-.9.6-2.1 1-3.5 1-2.7 0-4.9-1.8-5.7-4.2H3v2.6C4.7 19.8 8.1 22 12 22z" fill="#132206" />
                <path d="M6.3 13.8c-.2-.6-.3-1.2-.3-1.8s.1-1.2.3-1.8V7.6H3C2.4 8.9 2 10.4 2 12s.4 3.1 1 4.4l3.3-2.6z" fill="#132206" />
                <path d="M12 6c1.5 0 2.8.5 3.9 1.5l2.9-2.9C17 2.9 14.7 2 12 2 8.1 2 4.7 4.2 3 7.6l3.3 2.6C7.1 7.8 9.3 6 12 6z" fill="#132206" />
              </svg>
              <span>Continue with Google</span>
            </a>

            <div className="rounded-xl border border-[#ECE3CB] bg-[#FFFDF8] px-4 py-3.5 text-sm leading-relaxed text-[#55536B]">
              Access is by invitation from the Head of Department, Quality Assurance and Standards only.
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
