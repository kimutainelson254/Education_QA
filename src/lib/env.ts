import { getCloudflareContext } from "@opennextjs/cloudflare";

export interface QuasoQueueJob {
  type:
    | "phase1_probe"
    | "sync_sheets"
    | "evaluate_reminders"
    | "deliver_email"
    | "deliver_push"
    | "weekly_backup";
  probeId?: string;
  deliveryLogId?: string;
  recipientEmail?: string;
  subject?: string;
  htmlBody?: string;
  textBody?: string;
  priority?: number;
  triggeredBy?: string;
  createdAt: string;
}

export interface QuasoEnv {
  DB: D1Database;
  JOBS: Queue<QuasoQueueJob>;
  ASSETS: Fetcher;
  AUTH_LIMITER?: RateLimit;
  AI_LIMITER?: RateLimit;
  VERIFY_LIMITER?: RateLimit;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_SA_KEY?: string;
  REPORTS_SHEET_ID?: string;
  APP_BASE_URL?: string;
  SESSION_SECRET?: string;
  ADMIN_BOOTSTRAP_EMAIL?: string;
  API_KEY?: string;
  LLM_API_KEY?: string;
  FREELLMAPI_URL?: string;
  FREELLMAPI_API_KEY?: string;
  FREELLMAPI_MODEL?: string;
  MAILER_URL?: string;
  MAILER_KEY?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  ELM_KEY?: string;
  ELM_REPORT_BASE_URL?: string;
  PD_SSO_SECRET?: string;
  PD_HUB_BASE_URL?: string;
}

export async function getEnv(): Promise<QuasoEnv> {
  const { env } = await getCloudflareContext({ async: true });
  return env as unknown as QuasoEnv;
}
