import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getEnv } from "@/lib/env";
import { getDb } from "@/db";
import { storedFileChunks, storedFiles } from "@/db/schema";
import { getSessionUser } from "@/lib/auth/session";

const PROBE_FILE_ID = "phase1-demo-test-file";

export async function GET() {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user) {
    return NextResponse.json(
      { error: "Access denied. Only signed-in staff may read private files." },
      { status: 401 }
    );
  }
  const db = getDb(env.DB);
  const metaRows = await db
    .select()
    .from(storedFiles)
    .where(eq(storedFiles.id, PROBE_FILE_ID))
    .limit(1);

  if (!metaRows[0]) {
    return NextResponse.json({ exists: false, message: "No test file uploaded yet." });
  }

  const chunkRows = await db
    .select()
    .from(storedFileChunks)
    .where(eq(storedFileChunks.fileId, PROBE_FILE_ID))
    .orderBy(asc(storedFileChunks.chunkIndex));

  const combinedB64 = chunkRows.map((c) => c.dataBase64).join("");
  const bytes = Uint8Array.from(atob(combinedB64), (c) => c.charCodeAt(0));
  const content = new TextDecoder().decode(bytes);

  return NextResponse.json({
    exists: true,
    key: metaRows[0].fileName,
    content,
    uploadedAt: metaRows[0].createdAt,
  });
}

export async function POST() {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const content = `DEMO TEST private D1 file verified by ${user.role} at ${new Date().toISOString()}`;
  const bytes = new TextEncoder().encode(content);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  const dataBase64 = btoa(bin);
  const nowIso = new Date().toISOString();

  const db = getDb(env.DB);
  await db.delete(storedFiles).where(eq(storedFiles.id, PROBE_FILE_ID));
  await db.insert(storedFiles).values({
    id: PROBE_FILE_ID,
    fileName: "demo-test-file.txt",
    mimeType: "text/plain; charset=utf-8",
    sizeBytes: bytes.byteLength,
    uploadedByEmail: user.email,
    createdAt: nowIso,
  });
  await db.insert(storedFileChunks).values({
    id: `${PROBE_FILE_ID}:0`,
    fileId: PROBE_FILE_ID,
    chunkIndex: 0,
    dataBase64,
  });

  return NextResponse.json({ ok: true, key: "demo-test-file.txt", content });
}
