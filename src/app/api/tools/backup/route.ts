import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { createFullTableBackup, listBackupSnapshots } from "@/lib/backup/snapshot";

export async function GET() {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  if (auth.user.role !== "HOD") {
    return NextResponse.json(
      { error: "Database backups are restricted to the Head of QA." },
      { status: 403 }
    );
  }

  const snapshots = await listBackupSnapshots(env.DB);
  return NextResponse.json({
    snapshots: snapshots.map((s) => ({
      id: s.id,
      fileName: s.fileName,
      sizeBytes: s.sizeBytes,
      uploadedByEmail: s.uploadedByEmail,
      createdAt: s.createdAt,
      downloadUrl: `/api/files/${s.id}`,
    })),
  });
}

export async function POST() {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  if (auth.user.role !== "HOD") {
    return NextResponse.json(
      { error: "Only the Head of QA can trigger manual database backups." },
      { status: 403 }
    );
  }

  const created = await createFullTableBackup(env.DB, auth.user.email);
  return NextResponse.json({
    ok: true,
    ...created,
    downloadUrl: `/api/files/${created.fileId}`,
    message: `Created full backup snapshot ${created.fileName} (${Math.round(created.sizeBytes / 1024)} KB).`,
  });
}
