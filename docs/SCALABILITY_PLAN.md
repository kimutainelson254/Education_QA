# ELM QA Dashboard — Scalability, Speed & Reliability Plan

## 1. Multi-Year Data & Cloudflare D1 Capacity

- **Composite Indexes (`0005_tired_namorita.sql`):** Added targeted indexes on `observations(campus, observed_date)`, `daily_reports(campus, visit_date)`, `action_items(campus, status)`, `teachers(campus, status)`, alongside existing date/officer/teacher/norm indexes (`idx_obs_date`, `idx_obs_teacher`, `idx_obs_observer`, `idx_daily_date`, `idx_daily_officer`, `idx_action_status_due`).
- **Pre-Computed Period Rollups (`period_rollups`):** `src/lib/qa/rollups.ts` (`recomputePeriodRollups`) computes weekly and monthly counts, band splits, mean percentages, and daily visit totals once whenever data changes (`runSheetImport` or manual refresh on `/department/status`), saving full-table recalculation on view.
- **Multi-Year Archival Path:** D1 databases scale cleanly to 10 GB under paid plans (and 5 GB Free tier holds hundreds of thousands of QA rows). When older school years age beyond 3 academic years, full-table JSON snapshots (`quaso-backup-YYYY-MM-DD.json`) are archived safely, allowing safe year-bounded pruning without losing historical records.

## 2. Speed, Streaming & Bundle Discipline

- **Server-Side Pagination:** High-growth endpoints (`/api/observations`, `/api/people/teachers`, `/api/actions`) support query filtering (`q`, `campus`, `status`/`filter`) and server-side `page` / `limit` slicing.
- **Streaming SSR & Lazy Chart Chunks:** `src/app/page.tsx` wraps `<HomeOverview />` in React `<Suspense>` so shell navigation streams immediately, and `src/components/home-overview.tsx` loads Recharts components lazily (`next/dynamic`, `ssr: false`) only when rendered.

## 3. Queue Offloading & HOD Operational Status

- **Background Queues (`src/worker.ts`):** Sheet imports, email delivery (`deliver_email` with exponential retries + DLQ), reminder evaluation (`evaluate_reminders`), and Sunday weekly backups (`weekly_backup`) all run off HTTP request threads and use idempotent keys (`row_hash`, `dedupe_key`, `period_rollups.key`).
- **HOD System Status (`/department/status`):** Surfaces latest import runs, `period_rollups` cache freshness, queue failure/deferred counts, D1 file storage totals, and active sessions, with one-click `Recompute rollups` and `Queue Sheet Sync`.

## 4. Pre-Deploy Automated Checks

- `npm test`: Unit tests for Sheet normalisation, role/HOD safeguards, school calendar rules, watch list, overdue actions, clustering, Luhn-12, AI name scrubbing, `.docx` parsing, notification quota/digests, and same-origin security.
- `npm run typecheck`: Strict TypeScript check (`tsc --noEmit`).
- `npm run test:e2e`: Playwright + `@axe-core/playwright` (`AxeBuilder`) checking auth/role gates, cross-origin rejection, Google OIDC PKCE redirects, and WCAG 2.2 AA compliance.
