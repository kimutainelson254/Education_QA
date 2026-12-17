import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { observations, storedFileChunks, storedFiles } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { isSchoolLeaderRole } from "@/lib/settings/defaults";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  const { id } = await context.params;
  const db = getDb(env.DB);
  const fileRows = await db.select().from(storedFiles).where(eq(storedFiles.id, id)).limit(1);
  const file = fileRows[0];
  if (!file) {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }

  if (file.fileName.startsWith("quaso-backup-") && auth.user.role !== "HOD") {
    return NextResponse.json(
      { error: "Database backup files are restricted to the Head of QA." },
      { status: 403 }
    );
  }

  if (isSchoolLeaderRole(auth.user.role)) {
    const ownerEmailMatch =
      (file.uploadedByEmail || "").trim().toLowerCase() === auth.user.email.trim().toLowerCase();
    if (!ownerEmailMatch) {
      const linkedObs = await db
        .select({ observerName: observations.observerName })
        .from(observations)
        .where(eq(observations.rubricPdfFileId, id))
        .limit(1);
      const isMine =
        linkedObs[0] &&
        (linkedObs[0].observerName || "").trim().toLowerCase() === auth.user.name.trim().toLowerCase();
      if (!isMine) {
        return NextResponse.json(
          { error: "You can only download observation PDFs from your own records." },
          { status: 403 }
        );
      }
    }
  }

  const chunks = await db
    .select()
    .from(storedFileChunks)
    .where(eq(storedFileChunks.fileId, id))
    .orderBy(asc(storedFileChunks.chunkIndex));

  const fullB64 = chunks.map((c) => c.dataBase64).join("");
  const binaryStr = atob(fullB64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);

  await recordAudit(env.DB, {
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "file_downloaded",
    entityType: "stored_file",
    entityId: file.id,
    newValue: { fileName: file.fileName, sizeBytes: file.sizeBytes },
  });

  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "Content-Type": file.mimeType || "application/pdf",
      "Content-Disposition": `inline; filename="${file.fileName.replace(/"/g, "")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
