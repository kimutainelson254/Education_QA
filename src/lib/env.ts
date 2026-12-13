import { getCloudflareContext } from "@opennextjs/cloudflare";

export interface QuasoEnv {
  DB: D1Database;
  JOBS: Queue<{ type: string; probeId?: string; triggeredBy?: string; createdAt: string }>;
  ASSETS: Fetcher;
  AUTH_LIMITER?: RateLimit;
  AI_LIMITER?: RateLimit;
  VERIFY_LIMITER?: RateLimit;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_SA_KEY?: string;
  REPORTS_SHEET_ID?: string;
  SESSION_SECRET?: string;
  ADMIN_BOOTSTRAP_EMAIL?: string;
  API_KEY?: string;
  LLM_API_KEY?: string;
  MAILER_URL?: string;
  MAILER_KEY?: string;
}

export async function getEnv(): Promise<QuasoEnv> {
  const { env } = await getCloudflareContext({ async: true });
  return env as unknown as QuasoEnv;
}
