import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import {
  buildIqaMonthlyReport,
  createElmReportClient,
  ElmApiError,
  type BuildIqaReportOptions,
  type ElmAttachment,
  type IqaSourceBundle,
} from "../src/lib/elm_report_api/index.ts";
import { todayNairobiIso } from "../src/lib/qa/rules.ts";

interface CliArgs {
  mode: "draft" | "submit" | "dry-run";
  month: string;
  pdf: string;
  sourceFile: string;
}

/** Loads key=value pairs from `.env` if present without overriding existing process.env vars or logging secrets. */
function loadDotEnvIfPresent(rootDir: string): void {
  const envPath = path.join(rootDir, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function parseCliArgs(argv: string[]): CliArgs {
  let mode: CliArgs["mode"] = "draft";
  let month = "current";
  let pdf = "";
  let sourceFile = "";

  for (const arg of argv.slice(2)) {
    if (arg === "--dry-run") mode = "dry-run";
    else if (arg === "--submit") mode = "submit";
    else if (arg === "--draft") mode = "draft";
    else if (arg.startsWith("--month=")) month = arg.slice("--month=".length).trim() || "current";
    else if (arg.startsWith("--pdf=")) pdf = arg.slice("--pdf=".length).trim();
    else if (arg.startsWith("--source-file=")) sourceFile = arg.slice("--source-file=".length).trim();
  }

  return { mode, month, pdf, sourceFile };
}

function askTerminal(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (ans) => {
      rl.close();
      resolve(ans.trim());
    });
  });
}

async function fetchSourceBundle(
  targetYm: string,
  sourceFile: string
): Promise<IqaSourceBundle> {
  if (sourceFile) {
    const resolved = path.resolve(sourceFile);
    const raw = JSON.parse(fs.readFileSync(resolved, "utf8").replace(/^\uFEFF/, "")) as
      | IqaSourceBundle
      | { source: IqaSourceBundle };
    return "source" in raw && raw.source ? raw.source : (raw as IqaSourceBundle);
  }

  const baseUrl = String(
    process.env.QUASO_API_URL || "https://quaso-dashboard.kimutainelson254.workers.dev"
  )
    .trim()
    .replace(/\/+$/, "");
  const apiKey = String(process.env.QUASO_API_KEY || "").trim();
  if (!apiKey || apiKey === "your_quaso_api_key_here") {
    throw new Error(
      "QUASO_API_KEY is missing in .env (or pass --source-file=path/to/source.json for offline use)."
    );
  }

  const url = `${baseUrl}/api/v1/iqa-report-source?month=${encodeURIComponent(targetYm)}`;
  const res = await fetch(url, {
    headers: { "x-api-key": apiKey },
  });
  const text = await res.text();
  let json: { status?: string; message?: string; source?: IqaSourceBundle } | null = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok || !json?.source) {
    throw new Error(
      `Could not fetch IQA source from ${url} (${res.status}): ${json?.message || text.slice(0, 200)}`
    );
  }
  return json.source;
}

function extractKpiTargetsFromForm(
  formJson: Record<string, unknown> | null
): Partial<Record<string, string>> {
  if (!formJson) return {};
  const targets: Partial<Record<string, string>> = {};
  const fields = Array.isArray(formJson.fields) ? formJson.fields : [];
  for (const f of fields) {
    if (!f || typeof f !== "object") continue;
    const rec = f as Record<string, unknown>;
    if (rec.key !== "kpis" || !Array.isArray(rec.rows)) continue;
    for (const r of rec.rows) {
      if (r && typeof r === "object") {
        const rr = r as Record<string, unknown>;
        if (typeof rr.kpi === "string" && typeof rr.target === "string") {
          targets[rr.kpi] = rr.target;
        }
      }
    }
  }
  return targets;
}

async function main() {
  const rootDir = path.resolve(import.meta.dirname, "..");
  loadDotEnvIfPresent(rootDir);
  const args = parseCliArgs(process.argv);

  if (args.mode === "dry-run") {
    const ym = /^\d{4}-\d{2}$/.test(args.month)
      ? args.month
      : todayNairobiIso().slice(0, 7);
    const source = await fetchSourceBundle(ym, args.sourceFile);
    const built = buildIqaMonthlyReport(source);
    console.log("=== ELM IQA REPORT DRY RUN (NO API CALLS MADE) ===");
    console.log(`Month: ${built.month} (previous: ${built.prevMonth})`);
    console.log(
      `Counts: ${built.data.visits.length} visits, ${built.data.observations.length} obs campuses, ${built.data.curriculum.length} curriculum campuses, ${built.data.actionPlan.length} actionPlan rows, ${built.data.challenges.length} challenges, ${built.data.plan.length} plan rows`
    );
    if (built.warnings.length > 0) {
      console.log("\nWarnings:");
      for (const w of built.warnings) console.log(`- ${w}`);
    }
    console.log("\nPayload (`data`):");
    console.log(JSON.stringify(built.data, null, 2));
    return;
  }

  const client = createElmReportClient();

  // Mandatory Step 6 check before touching report endpoints
  const me = await client.whoAmI();
  if (String(me.unit || "").trim().toLowerCase() !== "iqa") {
    throw new Error(
      `Stopping: /me returned unit="${String(me.unit || "")}" (expected "iqa"). Verify this key belongs to Head of IQA.`
    );
  }
  console.log(`Verified ELM API key: ${String(me.name || "IQA User")} (unit: ${me.unit})`);

  const report = await client.getReport(args.month);
  if (!report.open) {
    console.log(
      `Reporting month ${args.month} is CLOSED: ${report.closedReason || "No reason returned."}`
    );
    return;
  }

  const sourceMonth =
    args.month === "current" && typeof report.month === "string" && /^\d{4}-\d{2}$/.test(report.month)
      ? report.month
      : /^\d{4}-\d{2}$/.test(args.month)
        ? args.month
        : todayNairobiIso().slice(0, 7);

  const [source, formJson] = await Promise.all([
    fetchSourceBundle(sourceMonth, args.sourceFile),
    client.getForm().catch(() => null),
  ]);

  let attachments: ElmAttachment[] | undefined;
  if (args.pdf) {
    console.log(`Uploading PDF attachment: ${path.basename(args.pdf)}...`);
    const uploaded = await client.uploadPdf(args.month, args.pdf);
    const existingAtt = Array.isArray(report.data?.attachments) ? report.data.attachments : [];
    attachments = [...existingAtt, uploaded];
    console.log(`Uploaded PDF (${uploaded.name}, ${uploaded.size} bytes).`);
  }

  const buildOpts: BuildIqaReportOptions = {
    kpiTargets: extractKpiTargetsFromForm(formJson),
    followUpFromLastMonth: Array.isArray(report.followUpFromLastMonth)
      ? report.followUpFromLastMonth
      : undefined,
    attachments,
  };
  const built = buildIqaMonthlyReport(source, buildOpts);

  if (built.warnings.length > 0) {
    console.log("\nBuilder warnings:");
    for (const w of built.warnings) console.log(`- ${w}`);
  }

  await client.saveAnswers(args.month, built.data);
  console.log(`Saved draft via PATCH /report/${args.month} for ${sourceMonth}.`);

  const checked = await client.check(args.month);
  console.log(`\nCheck result: ready=${Boolean(checked.ready)}`);
  if (Array.isArray(checked.missing) && checked.missing.length > 0) {
    console.log("Missing before submission:");
    for (const m of checked.missing) console.log(`- ${m}`);
  }
  if (Array.isArray(checked.unknownKeys) && checked.unknownKeys.length > 0) {
    console.log("Unknown keys flagged by API:");
    for (const k of checked.unknownKeys) console.log(`- ${k}`);
  }

  if (args.mode === "draft") {
    console.log("\nDraft complete (--draft mode; not submitted). Review in the ELM Dashboard or rerun with --submit when ready.");
    return;
  }

  if (!checked.ready) {
    console.error("\nCannot submit yet because /check reported missing requirements.");
    process.exitCode = 1;
    return;
  }

  const answer = await askTerminal(
    `\nReady to submit IQA monthly report for ${sourceMonth}. Type YES to confirm submission: `
  );
  if (answer !== "YES") {
    console.log("Submission cancelled by user.");
    return;
  }

  const submitted = await client.submit(args.month);
  console.log("Submitted successfully:", JSON.stringify(submitted));
}

main().catch((err) => {
  if (err instanceof ElmApiError) {
    console.error(`ELM Dashboard API error (${err.status}): ${err.message}`);
  } else {
    console.error(err instanceof Error ? err.message : String(err));
  }
  process.exitCode = 1;
});
