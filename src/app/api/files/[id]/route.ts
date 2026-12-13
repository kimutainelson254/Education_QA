import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { storedFileChunks, storedFiles } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { requireAuthorizedUser } from "@/lib/auth/permissions";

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

  const chunks = await db
    .select()
    .from(storedFileChunks)
    .where(eq(storedFileChunks.fileId, id))
    .orderBy(asc(storedFileChunks.chunkIndex));

  const fullB64 = chunks.map((c) => c.dataBase64).join("");
  const binaryStr = atob(fullB64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);

  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "Content-Type": file.mimeType || "application/pdf",
      "Content-Disposition": `inline; filename="${file.fileName.replace(/"/g, "")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
