import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { runGeminiRequest } from "@/lib/ai/gemini";

const AiRemarksSchema = z.object({
  teacher: z.string().trim().max(120).optional().default(""),
  campus: z.string().trim().max(120).optional().default(""),
  section: z.string().trim().max(80).optional().default(""),
  subject: z.string().trim().max(120).optional().default(""),
  className: z.string().trim().max(120).optional().default(""),
  lessonTitle: z.string().trim().max(240).optional().default(""),
  earned: z.coerce.number().min(0).max(500).optional().default(0),
  possible: z.coerce.number().min(0).max(500).optional().default(0),
  percentage: z.union([z.number(), z.string()]).optional().nullable(),
  items: z
    .array(
      z.object({
        domain: z.string(),
        indicator: z.string(),
        score: z.union([z.number(), z.string()]).optional().nullable(),
        status: z.string(),
        remark: z.string().optional().default(""),
      })
    )
    .min(1),
});

export async function POST(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  if (auth.user.role !== "HOD") {
    return NextResponse.json(
      { ok: false, error: "AI Remarks is restricted to HOD - QA." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = AiRemarksSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Missing rubric scores for AI remarks." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const pctLabel =
    d.percentage !== "" && d.percentage !== null && d.percentage !== undefined
      ? `${d.percentage}%`
      : "N/A";

  const lines = [
    `Teacher: ${d.teacher}`,
    `Campus: ${d.campus} | Section: ${d.section}`,
    `Subject: ${d.subject} | Class: ${d.className} | Lesson: ${d.lessonTitle}`,
    `Aggregate Score: ${d.earned} / ${d.possible} (${pctLabel})`,
    "",
    "RUBRIC SCORES & REMARKS:",
  ];

  for (const x of d.items) {
    const sc = x.status === "Scored" ? `${x.score ?? 0}/3` : x.status;
    lines.push(`- [${x.domain}] ${x.indicator} | Score: ${sc} | Remark: ${x.remark || "None"}`);
  }

  const prompt = [
    "Role: You are an expert Instructional Coach and Quality Assurance Analyst for ELM Schools.",
    "Task: Analyze raw text from a teacher observation rubric and convert it into a structured, professional, and actionable feedback summary.",
    "",
    "Output Structure & Formatting:",
    "Generate the response using exactly these sections and bold headings:",
    "",
    "[Summary Paragraph — do NOT add a heading for this paragraph]",
    "Write a single, concise paragraph (3-4 sentences) summarizing the teacher's overall performance. Balance their pedagogical strengths with the areas requiring immediate intervention.",
    "",
    "**Core Strengths**",
    "- List 3-4 bullet points highlighting the teacher's best practices.",
    "- Pull strictly from indicators that scored a 2 or 3, or where the observer left highly positive remarks.",
    "",
    "**Areas for Improvement**",
    "- List 3-4 bullet points identifying gaps in instruction, planning, or professionalism.",
    "- Pull strictly from indicators scoring 0 or 1, missing documentation (e.g., Records of Work), and specific constructive observer comments.",
    "",
    "**Actionable Recommendations**",
    "- Provide 3-5 specific, measurable, and highly practical steps the teacher must take to improve.",
    "- Transform the Areas for Improvement into direct coaching directives.",
    "",
    "Strict Guidelines:",
    "- Tone: Professional, objective, supportive, yet highly direct.",
    '- Perspective: Refer to the subject in the third person as "The teacher".',
    "- Accuracy: Never invent or hallucinate data. Ground every point strictly in the provided observer remarks and scores.",
    '- Formatting: Wrap ONLY the three section headings in double asterisks (**Core Strengths**, **Areas for Improvement**, **Actionable Recommendations**). Use plain "- " bullets.',
    "- No Fluff: Output only the structured analysis. Do not include introductory greetings, closing remarks, or any mention of numerical marks/percentages in the text.",
    "",
    "OBSERVATION DATA:",
    lines.join("\n"),
  ].join("\n");

  const aiRes = await runGeminiRequest(env, {
    userEmail: auth.user.email,
    reportType: "Lesson Observation",
    fieldName: "general_remarks",
    prompt,
    jsonMode: false,
    scrubRoster: false,
  });

  if (!aiRes.ok) {
    return NextResponse.json({ ok: false, error: aiRes.error }, { status: 502 });
  }

  return NextResponse.json({
    ok: true,
    remarks: aiRes.text,
    model: aiRes.model,
  });
}
