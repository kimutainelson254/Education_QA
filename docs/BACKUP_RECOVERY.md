# ELM QA Dashboard — Backups & Disaster Recovery Runbook

## 1. 30-Day Point-in-Time Recovery (Cloudflare D1 Time Travel)

Cloudflare D1 keeps continuous 30-day Time Travel snapshots automatically.

### Check Current Staging Bookmark

```powershell
cd c:\Users\user\Documents\ELM_Apps\quaso-dashboard
npx wrangler d1 time-travel info quaso-dashboard-db-staging --env staging
```

Verified on staging (`2026-12-13`): returned bookmark `00000067-00000002-00005140-c571e43a22a4f00352f476b5d042b0a6`.

### Restore Staging or Production to a Point in Time

> Always confirm the target database and record the current bookmark before restoring so you can revert forward if needed.

By bookmark:

```powershell
npx wrangler d1 time-travel restore quaso-dashboard-db-staging --bookmark=<BOOKMARK_ID> --env staging
```

By timestamp (ISO 8601 UTC):

```powershell
npx wrangler d1 time-travel restore quaso-dashboard-db-staging --timestamp=2026-12-13T06:00:00Z --env staging
```

For production (`quaso-dashboard-db`), replace `--env staging` and the database name after explicit owner approval.

---

## 2. Weekly Full-Table JSON Snapshots

Every Sunday at **06:00 UTC (09:00 EAT)**, the Worker Cron triggers a `weekly_backup` job (`src/lib/backup/snapshot.ts`) that exports all 18 QA and configuration tables into a private JSON snapshot (`quaso-backup-YYYY-MM-DD.json`) stored in `stored_files` / `stored_file_chunks`.

- **Manual Snapshot & Download:** The Head of QA (HOD) can create or download snapshots anytime from **Sheet sync (`/tools/sync`) → Weekly Full-Table Snapshots** (`GET /api/tools/backup`, `POST /api/tools/backup`).
- **Access & Audit:** Downloads via `/api/files/[id]` for `quaso-backup-*` files are restricted strictly to active `HOD` users and recorded in `audit_logs` (`file_downloaded`).
