import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { observations, storedFileChunks, storedFiles } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { isSchoolLeaderRole } from "@/lib/settings/defaults";

const CHUNK_SIZE = 200_000;
const MAX_PDF_BYTES = 10 * 1024 * 1024;

const SavePdfSchema = z.object({
  id: z.string().trim().min(1).max(80),
  pdfBase64: z.string().min(10),
  pdfQAName: z.string().trim().min(1).max(160).optional().default("Observation.pdf"),
});

export async function POST(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  const canLessonForm = auth.user.role === "HOD" || auth.perms.has("lesson.observation");
  if (!canLessonForm) {
    return NextResponse.json(
      { success: false, error: "Permission denied." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = SavePdfSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: "Invalid PDF upload payload." }, { status: 400 });
  }

  const cleanB64 = parsed.data.pdfBase64.replace(/^data:application\/pdf;base64,/i, "").trim();
  let binary: string;
  try {
    binary = atob(cleanB64);
  } catch {
    return NextResponse.json({ success: false, error: "Malformed PDF data." }, { status: 400 });
  }

  if (binary.length <= 0 || binary.length > MAX_PDF_BYTES) {
    return NextResponse.json(
      { success: false, error: "PDF file must be smaller than 10 MB." },
      { status: 400 }
    );
  }

  if (!binary.startsWith("%PDF-")) {
    return NextResponse.json(
      { success: false, error: "Uploaded document is not a valid PDF." },
      { status: 400 }
    );
  }

  const db = getDb(env.DB);
  const obsRows = await db
    .select({ id: observations.id, observerName: observations.observerName })
    .from(observations)
    .where(eq(observations.id, parsed.data.id))
    .limit(1);

  if (!obsRows[0]) {
    return NextResponse.json({ success: false, error: "Observation record not found." }, { status: 404 });
  }

  if (
    isSchoolLeaderRole(auth.user.role) &&
    (obsRows[0].observerName || "").trim().toLowerCase() !== auth.user.name.trim().toLowerCase()
  ) {
    return NextResponse.json(
      { success: false, error: "You can only attach a PDF to your own observation." },
      { status: 403 }
    );
  }

  const fileId = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const safeFileName = parsed.data.pdfQAName.replace(/[\\/:*?"<>|]+/g, "-").slice(0, 140);

  await db.insert(storedFiles).values({
    id: fileId,
    fileName: safeFileName,
    mimeType: "application/pdf",
    sizeBytes: binary.length,
    uploadedByEmail: auth.user.email,
    createdAt: nowIso,
  });

  for (let offset = 0, idx = 0; offset < cleanB64.length; offset += CHUNK_SIZE, idx++) {
    await db.insert(storedFileChunks).values({
      id: `${fileId}:${idx}`,
      fileId,
      chunkIndex: idx,
      dataBase64: cleanB64.slice(offset, offset + CHUNK_SIZE),
    });
  }

  const pdfUrl = `/api/files/${fileId}`;
  await db
    .update(observations)
    .set({
      rubricPdfUrl: pdfUrl,
      rubricPdfFileId: fileId,
    })
    .where(eq(observations.id, parsed.data.id));

  await recordAudit(env.DB, {
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "observation_pdf_saved",
    entityType: "observation",
    entityId: parsed.data.id,
    newValue: { fileId, fileName: safeFileName, sizeBytes: binary.length },
  });

  return NextResponse.json({
    success: true,
    fileId,
    url: pdfUrl,
  });
}
