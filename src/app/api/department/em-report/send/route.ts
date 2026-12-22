import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import {
  buildIqaMonthlyReport,
  createElmReportClient,
  ElmApiError,
  type ElmAttachment,
  type IqaReportApiData,
  type RagOption,
} from "@/lib/elm_report_api";
import { loadIqaReportSource } from "@/lib/elm_report_api/source";
import { todayNairobiIso } from "@/lib/qa/rules";

const AttachmentSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  size: z.number().nonnegative(),
});

const SendActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("push_draft"),
    month: z.string().regex(/^(?:\d{4}-\d{2}|current)$/, "Choose a valid month (YYYY-MM)."),
    overrides: z
      .object({
        preparedBy: z.string().trim().optional(),
        overall: z.enum(["", "Green", "Amber", "Red"]).optional(),
        achievements: z.string().trim().optional(),
        concerns: z.string().trim().optional(),
        support: z.string().trim().optional(),
        bulletin: z.string().trim().optional(),
        attachments: z.array(AttachmentSchema).optional(),
      })
      .optional(),
  }),
  z.object({
    action: z.literal("submit"),
    month: z.string().regex(/^(?:\d{4}-\d{2}|current)$/, "Choose a valid month (YYYY-MM)."),
  }),
]);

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

function getClientFromEnv(env: { ELM_KEY?: string; ELM_REPORT_BASE_URL?: string }) {
  return createElmReportClient({
    apiKey: env.ELM_KEY,
    baseUrl: env.ELM_REPORT_BASE_URL,
  });
}

async function verifyIqaClient(env: { ELM_KEY?: string; ELM_REPORT_BASE_URL?: string }) {
  const client = getClientFromEnv(env);
  const me = await client.whoAmI();
  if (String(me.unit || "").trim().toLowerCase() !== "iqa") {
    throw new ElmApiError(
      403,
      `ELM API key returned unit "${String(me.unit || "")}" instead of "iqa".`
    );
  }
  return { client, me };
}

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  if (auth.user.role !== "HOD") {
    return NextResponse.json(
      { error: "Access restricted to the Head of QA." },
      { status: 403 }
    );
  }

  const reqMonth = (request.nextUrl.searchParams.get("month") || "").trim() || todayNairobiIso().slice(0, 7);
  if (!/^(?:\d{4}-\d{2}|current)$/.test(reqMonth)) {
    return NextResponse.json({ error: "Invalid month parameter." }, { status: 400 });
  }

  if (!env.ELM_KEY?.trim()) {
    return NextResponse.json({
      configured: false,
      error: "ELM_KEY secret is not configured on this server yet.",
    });
  }

  try {
    const { client, me } = await verifyIqaClient(env);
    const report = await client.getReport(reqMonth);
    return NextResponse.json({
      configured: true,
      me: {
        name: me.name || "",
        role: me.role || "",
        unit: me.unit || "",
        unitName: me.unitName || "",
      },
      report: {
        month: report.month || reqMonth,
        open: Boolean(report.open),
        closedReason: report.closedReason || "",
        due: report.due || null,
        status: report.status || "",
        review: report.review || null,
        attachments: Array.isArray(report.data?.attachments) ? report.data.attachments : [],
        savedData: report.data || null,
      },
    });
  } catch (err) {
    const status = err instanceof ElmApiError && err.status >= 400 ? err.status : 502;
    return NextResponse.json(
      {
        configured: true,
        error: err instanceof Error ? err.message : "Could not reach ELM Dashboard.",
      },
      { status }
    );
  }
}

export async function POST(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  if (auth.user.role !== "HOD") {
    return NextResponse.json(
      { error: "Only the Head of QA can push or submit the IQA report." },
      { status: 403 }
    );
  }

  if (!env.ELM_KEY?.trim()) {
    return NextResponse.json(
      { error: "ELM_KEY secret is not configured on Cloudflare Workers yet." },
      { status: 500 }
    );
  }

  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    try {
      const form = await request.formData();
      const month = String(form.get("month") || "").trim() || todayNairobiIso().slice(0, 7);
      const file = form.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "Select a PDF file to upload." }, { status: 400 });
      }
      if (!/^(?:\d{4}-\d{2}|current)$/.test(month)) {
        return NextResponse.json({ error: "Invalid month format." }, { status: 400 });
      }

      const { client } = await verifyIqaClient(env);
      const report = await client.getReport(month);
      if (!report.open) {
        return NextResponse.json(
          { error: report.closedReason || `Reporting month ${month} is closed.` },
          { status: 400 }
        );
      }

      const bytes = new Uint8Array(await file.arrayBuffer());
      const attachment = await client.uploadPdfBytes(month, bytes, file.name);
      const existingAtt: ElmAttachment[] = Array.isArray(report.data?.attachments)
        ? (report.data.attachments as ElmAttachment[])
        : [];
      const nextAttachments = [
        ...existingAtt.filter((a) => a.id !== attachment.id),
        attachment,
      ];

      await client.saveAnswers(month, { attachments: nextAttachments });

      await recordAudit(env.DB, {
        actorUserId: auth.user.id,
        actorEmail: auth.user.email,
        action: "elm_pdf_uploaded",
        entityType: "elm_report",
        entityId: month,
        newValue: { fileName: attachment.name, size: attachment.size },
      });

      return NextResponse.json({
        ok: true,
        attachment,
        attachments: nextAttachments,
        message: `Uploaded ${attachment.name} (${Math.round(attachment.size / 1024)} KB) to ELM Dashboard.`,
      });
    } catch (err) {
      const status = err instanceof ElmApiError && err.status >= 400 ? err.status : 500;
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "PDF upload failed." },
        { status }
      );
    }
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = SendActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid request payload." },
      { status: 400 }
    );
  }

  const reqData = parsed.data;

  try {
    const { client } = await verifyIqaClient(env);
    const report = await client.getReport(reqData.month);
    if (!report.open) {
      return NextResponse.json(
        { error: report.closedReason || `Reporting month ${reqData.month} is closed.` },
        { status: 400 }
      );
    }

    if (reqData.action === "submit") {
      const check = await client.check(reqData.month);
      if (!check.ready) {
        return NextResponse.json(
          {
            error: `Cannot submit yet. Missing required fields: ${(check.missing || []).join(", ") || "see check details"}.`,
            check,
          },
          { status: 400 }
        );
      }
      const submitted = await client.submit(reqData.month);
      await recordAudit(env.DB, {
        actorUserId: auth.user.id,
        actorEmail: auth.user.email,
        action: "elm_report_submitted",
        entityType: "elm_report",
        entityId: reqData.month,
        newValue: { status: "Submitted" },
      });
      return NextResponse.json({
        ok: true,
        submitted,
        check,
        message: `Submitted ${report.month || reqData.month} IQA Monthly Report to the Education Manager.`,
      });
    }

    const sourceMonth =
      reqData.month === "current" &&
      typeof report.month === "string" &&
      /^\d{4}-\d{2}$/.test(report.month)
        ? report.month
        : reqData.month;

    const [source, formJson] = await Promise.all([
      loadIqaReportSource(env.DB, sourceMonth),
      client.getForm().catch(() => null),
    ]);

    const existingAttachments = Array.isArray(report.data?.attachments)
      ? (report.data.attachments as ElmAttachment[])
      : undefined;

    const built = buildIqaMonthlyReport(source, {
      kpiTargets: extractKpiTargetsFromForm(formJson),
      followUpFromLastMonth: Array.isArray(report.followUpFromLastMonth)
        ? report.followUpFromLastMonth
        : undefined,
      attachments: reqData.overrides?.attachments ?? existingAttachments,
    });

    const payload: IqaReportApiData = { ...built.data };
    const ov = reqData.overrides;
    if (ov) {
      if (ov.preparedBy !== undefined && ov.preparedBy.trim()) {
        payload.preparedBy = ov.preparedBy.trim();
      }
      if (ov.overall !== undefined && ov.overall !== "") {
        payload.overall = ov.overall as RagOption;
      }
      if (ov.achievements !== undefined && ov.achievements.trim()) {
        payload.achievements = ov.achievements.trim();
      }
      if (ov.concerns !== undefined && ov.concerns.trim()) {
        payload.concerns = ov.concerns.trim();
      }
      if (ov.support !== undefined && ov.support.trim()) {
        payload.support = ov.support.trim();
      }
      if (ov.bulletin !== undefined && ov.bulletin.trim()) {
        payload.bulletin = ov.bulletin.trim();
      }
    }

    await client.saveAnswers(reqData.month, payload);
    const check = await client.check(reqData.month);

    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "elm_draft_pushed",
      entityType: "elm_report",
      entityId: sourceMonth,
      newValue: {
        ready: Boolean(check.ready),
        visits: payload.visits.length,
        observations: payload.observations.length,
        actionPlan: payload.actionPlan.length,
      },
    });

    return NextResponse.json({
      ok: true,
      month: sourceMonth,
      warnings: built.warnings,
      counts: {
        visits: payload.visits.length,
        observations: payload.observations.length,
        curriculum: payload.curriculum.length,
        actionPlan: payload.actionPlan.length,
        challenges: payload.challenges.length,
        plan: payload.plan.length,
      },
      check,
      message: check.ready
        ? `Draft saved for ${sourceMonth} — all checks passed and ready to submit.`
        : `Draft saved for ${sourceMonth}. Review missing items below before submitting.`,
    });
  } catch (err) {
    const status = err instanceof ElmApiError && err.status >= 400 ? err.status : 500;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not send draft to ELM Dashboard." },
      { status }
    );
  }
}
