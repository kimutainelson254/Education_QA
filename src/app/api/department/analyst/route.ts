import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  analystReports,
  notifications,
  storedFileChunks,
  storedFiles,
  users,
} from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { todayNairobiIso } from "@/lib/qa/rules";

const MAX_BYTES = 7 * 1024 * 1024; // 7 MB D1 chunk budget
const CHUNK_SIZE = 240_000;

export async function GET() {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  const canView =
    auth.perms.has("analyst") ||
    auth.perms.has("analyst.upload") ||
    auth.perms.has("tracker") ||
    auth.user.role === "HOD";
  if (!canView) {
    return NextResponse.json({ error: "Access denied for Analyst uploads." }, { status: 403 });
  }

  const db = getDb(env.DB);
  const rows = await db
    .select()
    .from(analystReports)
    .orderBy(desc(analystReports.uploadedAt));

  return NextResponse.json({
    canUpload: auth.perms.has("analyst.upload") || auth.user.role === "HOD",
    reports: rows,
  });
}

export async function POST(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "analyst.upload");
  if ("response" in auth) return auth.response;

  const form = await request.formData();
  const file = form.get("file");
  const reportType = String(form.get("reportType") || "Weekly").trim();
  const periodStart = String(form.get("periodStart") || "").trim();
  const periodEnd = String(form.get("periodEnd") || "").trim();
  const month = String(form.get("month") || "").trim();
  const note = String(form.get("note") || "").trim();

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Select a PDF file to upload." }, { status: 400 });
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "PDF file must be between 1 byte and 7 MB." },
      { status: 400 }
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  // Content inspection: verify %PDF- magic header (never trust filename extension alone)
  const header = String.fromCharCode(...bytes.slice(0, 5));
  if (header !== "%PDF-") {
    return NextResponse.json(
      { error: "The selected file is not a valid PDF document (invalid file header)." },
      { status: 400 }
    );
  }

  const db = getDb(env.DB);
  const nowIso = new Date().toISOString();
  const fileId = crypto.randomUUID();
  const reportId = `ANR-${todayNairobiIso().replace(/-/g, "")}-${fileId.slice(0, 6).toUpperCase()}`;

  await db.insert(storedFiles).values({
    id: fileId,
    fileName: file.name.slice(0, 120),
    mimeType: "application/pdf",
    sizeBytes: bytes.length,
    uploadedByEmail: auth.user.email,
    createdAt: nowIso,
  });

  // Base64 chunked into stored_file_chunks
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  const b64 = btoa(binary);

  for (let offset = 0, idx = 0; offset < b64.length; offset += CHUNK_SIZE, idx++) {
    await db.insert(storedFileChunks).values({
      id: `${fileId}:${idx}`,
      fileId,
      chunkIndex: idx,
      dataBase64: b64.slice(offset, offset + CHUNK_SIZE),
    });
  }

  const pdfUrl = `/api/files/${fileId}`;
  await db.insert(analystReports).values({
    id: reportId,
    uploadedAt: nowIso,
    reportType,
    periodStart: periodStart || null,
    periodEnd: periodEnd || null,
    month: month || null,
    fileName: file.name.slice(0, 120),
    pdfUrl,
    storedFileId: fileId,
    uploadedBy: auth.user.name,
    uploaderEmail: auth.user.email,
    note: note || null,
    status: "Uploaded",
    rowHash: `app:anr:${reportId}:${nowIso}`,
    sourceSheet: "App",
    importedAt: nowIso,
  });

  await recordAudit(env.DB, {
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "analyst_report_uploaded",
    entityType: "analyst_report",
    entityId: reportId,
    newValue: { fileName: file.name, reportType, periodStart, month },
  });

  // Notify HOD, Education Manager, and team reviewers via the Notification Bell
  const activeUsers = await db
    .select({ id: users.id, email: users.email, role: users.role, status: users.status })
    .from(users)
    .where(eq(users.status, "Active"));
  const periodLabel =
    reportType === "Weekly" && periodStart
      ? `${periodStart}${periodEnd ? ` to ${periodEnd}` : ""}`
      : month || "current period";
  const recipientTargets = activeUsers.filter(
    (u) => u.role === "HOD" || u.role === "Education Manager" || u.role === "QUASO"
  );
  const seenEmails = new Set<string>();
  for (const recipient of recipientTargets) {
    const emailLow = recipient.email.trim().toLowerCase();
    if (!emailLow || seenEmails.has(emailLow)) continue;
    seenEmails.add(emailLow);
    await db.insert(notifications).values({
      id: crypto.randomUUID(),
      userEmail: emailLow,
      userId: recipient.id,
      type: "analyst_upload",
      title: `Data Analyst uploaded a ${reportType} report`,
      body: `${auth.user.name} uploaded ${file.name.slice(0, 80)} (${periodLabel}).${note ? ` Note: ${note.slice(0, 100)}` : ""}`,
      link: "/department/analyst",
      priority: 2,
      channelsJson: JSON.stringify(["in_app"]),
      createdAt: nowIso,
    });
  }

  return NextResponse.json({
    ok: true,
    id: reportId,
    pdfUrl,
    message: `Uploaded ${file.name} privately to D1 storage.`,
  });
}

export async function DELETE(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "analyst.upload");
  if ("response" in auth) return auth.response;

  const id = request.nextUrl.searchParams.get("id") || "";
  if (!id) return NextResponse.json({ error: "Missing report ID." }, { status: 400 });

  const db = getDb(env.DB);
  const rows = await db
    .select()
    .from(analystReports)
    .where(eq(analystReports.id, id))
    .limit(1);
  const row = rows[0];
  if (!row) return NextResponse.json({ error: "Report not found." }, { status: 404 });

  await db.delete(analystReports).where(eq(analystReports.id, id));
  if (row.storedFileId) {
    await db.delete(storedFiles).where(eq(storedFiles.id, row.storedFileId));
  }

  await recordAudit(env.DB, {
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "analyst_report_deleted",
    entityType: "analyst_report",
    entityId: id,
    oldValue: { fileName: row.fileName },
  });

  return NextResponse.json({ ok: true, message: `Deleted ${row.fileName}.` });
}
