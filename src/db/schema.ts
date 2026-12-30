import { index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

// ============================================================================
// 1. Auth, Users, Invitations, Sessions & Private File Store (Phase 1 & 3)
// ============================================================================

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull().unique(),
    name: text("name").notNull(),
    role: text("role").notNull(), // HOD | QUASO | Data Analyst | Education Manager | Headteacher | Principal
    section: text("section"),
    sectionHead: integer("section_head", { mode: "boolean" }).notNull().default(false),
    campusScope: text("campus_scope"),
    dailyTarget: integer("daily_target").notNull().default(3),
    status: text("status").notNull().default("Active"), // Active | Suspended | Revoked
    revokedAt: text("revoked_at"),
    lastLoginAt: text("last_login_at"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    index("idx_users_status").on(t.status),
    index("idx_users_role_status").on(t.role, t.status),
  ]
);

export const invitations = sqliteTable(
  "invitations",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    role: text("role").notNull(),
    section: text("section"),
    sectionHead: integer("section_head", { mode: "boolean" }).notNull().default(false),
    campusScope: text("campus_scope"),
    dailyTarget: integer("daily_target").notNull().default(3),
    tokenHash: text("token_hash"),
    invitedBy: text("invited_by").notNull(),
    expiresAt: text("expires_at").notNull(),
    acceptedAt: text("accepted_at"),
    cancelledAt: text("cancelled_at"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    index("idx_invites_email").on(t.email),
    index("idx_invites_created").on(t.createdAt),
  ]
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    userAgent: text("user_agent"),
    ipHint: text("ip_hint"),
    createdAt: text("created_at").notNull(),
    lastSeenAt: text("last_seen_at").notNull(),
    expiresAt: text("expires_at").notNull(),
    revokedAt: text("revoked_at"),
  },
  (t) => [
    index("idx_sessions_user").on(t.userId),
    index("idx_sessions_active").on(t.revokedAt, t.expiresAt),
  ]
);

export const phase1ProbeRows = sqliteTable("phase1_probe_rows", {
  id: text("id").primaryKey(),
  note: text("note").notNull(),
  createdByEmail: text("created_by_email").notNull(),
  createdAt: text("created_at").notNull(),
});

export const queueProbeLogs = sqliteTable("queue_probe_logs", {
  id: text("id").primaryKey(),
  jobType: text("job_type").notNull(),
  payloadJson: text("payload_json").notNull(),
  status: text("status").notNull(),
  processedAt: text("processed_at").notNull(),
});

export const storedFiles = sqliteTable("stored_files", {
  id: text("id").primaryKey(),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  uploadedByEmail: text("uploaded_by_email").notNull(),
  createdAt: text("created_at").notNull(),
});

export const storedFileChunks = sqliteTable(
  "stored_file_chunks",
  {
    id: text("id").primaryKey(),
    fileId: text("file_id")
      .notNull()
      .references(() => storedFiles.id, { onDelete: "cascade" }),
    chunkIndex: integer("chunk_index").notNull(),
    dataBase64: text("data_base64").notNull(),
  },
  (t) => [index("idx_file_chunks_lookup").on(t.fileId, t.chunkIndex)]
);

// ============================================================================
// 2. Settings, Audit Log & Importer Run Telemetry
// ============================================================================

export const appSettings = sqliteTable("app_settings", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull(),
  updatedBy: text("updated_by"),
  updatedAt: text("updated_at").notNull(),
});

export const workplanMonthActivities = sqliteTable("workplan_month_activities", {
  id: text("id").primaryKey(),
  month: text("month").notNull(),
  activityType: text("activity_type").notNull(),
  label: text("label").notNull(),
  startDate: text("start_date").notNull(),
  endDate: text("end_date").notNull(),
  campus: text("campus"),
  notes: text("notes"),
  updatedAt: text("updated_at").notNull(),
});

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    actorUserId: text("actor_user_id"),
    actorEmail: text("actor_email"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    oldValueJson: text("old_value_json"),
    newValueJson: text("new_value_json"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("idx_audit_created").on(t.createdAt)]
);

export const importRuns = sqliteTable(
  "import_runs",
  {
    id: text("id").primaryKey(),
    mode: text("mode").notNull(), // dry_run | live | cron
    triggeredBy: text("triggered_by").notNull(),
    status: text("status").notNull(), // ok | error
    summaryJson: text("summary_json").notNull(),
    comparisonJson: text("comparison_json").notNull(),
    startedAt: text("started_at").notNull(),
    finishedAt: text("finished_at").notNull(),
  },
  (t) => [index("idx_import_started").on(t.startedAt)]
);

// ============================================================================
// 3. Imported QA Operations Tables (All 16 Legacy Sheet Tabs)
// ============================================================================

export const observations = sqliteTable(
  "observations",
  {
    id: text("id").primaryKey(),
    submittedAt: text("submitted_at"),
    campus: text("campus"),
    section: text("section"),
    teacherName: text("teacher_name"),
    rubric: text("rubric"),
    observationType: text("observation_type"),
    observedDate: text("observed_date"), // YYYY-MM-DD
    timeIn: text("time_in"),
    timeOut: text("time_out"),
    observerName: text("observer_name"),
    observerTitle: text("observer_title"),
    scoreEarned: real("score_earned"),
    scorePossible: real("score_possible"),
    percentage: real("percentage"),
    indicatorsRated: integer("indicators_rated"),
    indicatorsExcluded: integer("indicators_excluded"),
    indicatorsNotRated: integer("indicators_not_rated"),
    generalRemarks: text("general_remarks"),
    subject: text("subject"),
    className: text("class_name"),
    lessonTitle: text("lesson_title"),
    learnersCount: integer("learners_count"),
    rubricPdfUrl: text("rubric_pdf_url"),
    rubricPdfFileId: text("rubric_pdf_file_id"),
    rowHash: text("row_hash").notNull(),
    sourceSheet: text("source_sheet"),
    sourceRow: integer("source_row"),
    importedAt: text("imported_at"),
  },
  (t) => [
    index("idx_obs_date").on(t.observedDate),
    index("idx_obs_campus").on(t.campus, t.section),
    index("idx_obs_campus_date").on(t.campus, t.observedDate),
    index("idx_obs_teacher").on(t.teacherName),
    index("idx_obs_observer").on(t.observerName),
    index("idx_obs_obs_date").on(t.observerName, t.observedDate),
  ]
);

export const observationDetails = sqliteTable(
  "observation_details",
  {
    id: text("id").primaryKey(),
    observationId: text("observation_id").notNull(),
    observedDate: text("observed_date"),
    campus: text("campus"),
    section: text("section"),
    teacherName: text("teacher_name"),
    observationType: text("observation_type"),
    observerName: text("observer_name"),
    domain: text("domain"),
    indicator: text("indicator"),
    score: real("score"),
    status: text("status"),
    remark: text("remark"),
    subject: text("subject"),
    className: text("class_name"),
    lessonTitle: text("lesson_title"),
    learnersCount: integer("learners_count"),
    rowHash: text("row_hash").notNull(),
    sourceSheet: text("source_sheet"),
    sourceRow: integer("source_row"),
    importedAt: text("imported_at"),
  },
  (t) => [index("idx_obsdet_obs_id").on(t.observationId)]
);

export const observerTrackingLegacy = sqliteTable(
  "observer_tracking_legacy",
  {
    id: text("id").primaryKey(),
    observerName: text("observer_name"),
    observedDate: text("observed_date"),
    campus: text("campus"),
    section: text("section"),
    teacherObserved: text("teacher_observed"),
    observationType: text("observation_type"),
    percentage: real("percentage"),
    rowHash: text("row_hash").notNull(),
    sourceSheet: text("source_sheet"),
    sourceRow: integer("source_row"),
    importedAt: text("imported_at"),
  },
  (t) => [index("idx_trk_leg_date").on(t.observedDate)]
);

export const dailyReports = sqliteTable(
  "daily_reports",
  {
    id: text("id").primaryKey(),
    submittedAt: text("submitted_at"),
    officerName: text("officer_name"),
    section: text("section"),
    campus: text("campus"),
    sectionVisited: text("section_visited"),
    visitDate: text("visit_date"),
    reportingTime: text("reporting_time"),
    lateBusesCount: integer("late_buses_count"),
    arrivalComments: text("arrival_comments"),
    routineType: text("routine_type"),
    routineStart: text("routine_start"),
    routineEnd: text("routine_end"),
    lessonsBegan: text("lessons_began"),
    routineComments: text("routine_comments"),
    cleanliness: text("cleanliness"),
    environmentComments: text("environment_comments"),
    snackSupervised: text("snack_supervised"),
    lunchSupervised: text("lunch_supervised"),
    homeTimeSupervised: text("home_time_supervised"),
    breaksComments: text("breaks_comments"),
    schoolActivity: text("school_activity"),
    activityDetails: text("activity_details"),
    fewerLessonsReason: text("fewer_lessons_reason"),
    generalNotes: text("general_notes"),
    officerEmail: text("officer_email"),
    lessonsObserved: integer("lessons_observed"),
    teachersObservedText: text("teachers_observed_text"),
    rubricLinksText: text("rubric_links_text"),
    bookScrutiny: text("book_scrutiny"),
    bookScrutinyNotes: text("book_scrutiny_notes"),
    lessonPlansRating: text("lesson_plans_rating"),
    lessonPlansNotes: text("lesson_plans_notes"),
    schemesOfWorkRating: text("schemes_of_work_rating"),
    schemesOfWorkNotes: text("schemes_of_work_notes"),
    syllabusCoverage: text("syllabus_coverage"),
    syllabusNotes: text("syllabus_notes"),
    followUpRating: text("follow_up_rating"),
    followUpNotes: text("follow_up_notes"),
    redFlags: text("red_flags"),
    greenFlags: text("green_flags"),
    pdfUrl: text("pdf_url"),
    pdfFileId: text("pdf_file_id"),
    teachersAbsentText: text("teachers_absent_text"),
    lateBusesText: text("late_buses_text"),
    isNonObservation: integer("is_non_observation", { mode: "boolean" })
      .notNull()
      .default(false),
    rowHash: text("row_hash").notNull(),
    sourceSheet: text("source_sheet"),
    sourceRow: integer("source_row"),
    importedAt: text("imported_at"),
  },
  (t) => [
    index("idx_daily_date").on(t.visitDate),
    index("idx_daily_officer").on(t.officerEmail, t.visitDate),
    index("idx_daily_campus_date").on(t.campus, t.visitDate),
  ]
);

export const weeklyReports = sqliteTable(
  "weekly_reports",
  {
    id: text("id").primaryKey(),
    submittedAt: text("submitted_at"),
    officerName: text("officer_name"),
    section: text("section"),
    weekStart: text("week_start"),
    weekEnd: text("week_end"),
    lessonsObserved: integer("lessons_observed"),
    avgScore: real("avg_score"),
    lateBuses: integer("late_buses"),
    operationalOverview: text("operational_overview"),
    safetyIssue: text("safety_issue"),
    safetyAction: text("safety_action"),
    academicIssue: text("academic_issue"),
    academicAction: text("academic_action"),
    curriculumIssue: text("curriculum_issue"),
    curriculumAction: text("curriculum_action"),
    systemicWeaknesses: text("systemic_weaknesses"),
    trainingConducted: text("training_conducted"),
    recommendations: text("recommendations"),
    pacingCurriculum: text("pacing_curriculum"),
    commendations: text("commendations"),
    officerEmail: text("officer_email"),
    daysReported: integer("days_reported"),
    redFlags: text("red_flags"),
    greenFlags: text("green_flags"),
    actionsClosed: integer("actions_closed"),
    pdfUrl: text("pdf_url"),
    pdfFileId: text("pdf_file_id"),
    status: text("status"),
    staffingIssue: text("staffing_issue"),
    staffingAction: text("staffing_action"),
    reportMode: text("report_mode"),
    rowHash: text("row_hash").notNull(),
    sourceSheet: text("source_sheet"),
    sourceRow: integer("source_row"),
    importedAt: text("imported_at"),
  },
  (t) => [index("idx_weekly_period").on(t.weekStart, t.officerEmail)]
);

export const monthlyReports = sqliteTable(
  "monthly_reports",
  {
    id: text("id").primaryKey(),
    submittedAt: text("submitted_at"),
    officerName: text("officer_name"),
    section: text("section"),
    month: text("month"),
    weeksIncluded: text("weeks_included"),
    lessonsObserved: integer("lessons_observed"),
    avgScore: real("avg_score"),
    lateBuses: integer("late_buses"),
    overview: text("overview"),
    keyIssues: text("key_issues"),
    actionsStatus: text("actions_status"),
    training: text("training"),
    pacingCurriculum: text("pacing_curriculum"),
    commendations: text("commendations"),
    prioritiesNextMonth: text("priorities_next_month"),
    officerEmail: text("officer_email"),
    pdfUrl: text("pdf_url"),
    pdfFileId: text("pdf_file_id"),
    status: text("status"),
    rowHash: text("row_hash").notNull(),
    sourceSheet: text("source_sheet"),
    sourceRow: integer("source_row"),
    importedAt: text("imported_at"),
  },
  (t) => [index("idx_monthly_period").on(t.month, t.officerEmail)]
);

export const actionItems = sqliteTable(
  "action_items",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at"),
    officerName: text("officer_name"),
    officerEmail: text("officer_email"),
    weekStart: text("week_start"),
    weekEnd: text("week_end"),
    category: text("category"),
    issue: text("issue"),
    actionPlan: text("action_plan"),
    status: text("status"),
    closedOn: text("closed_on"),
    ownerName: text("owner_name"),
    dueDate: text("due_date"),
    priority: text("priority"),
    lastUpdated: text("last_updated"),
    escalated: text("escalated"),
    closureNote: text("closure_note"),
    campus: text("campus"),
    issueTitle: text("issue_title"),
    actionTitle: text("action_title"),
    sourceType: text("source_type"),
    sourceRef: text("source_ref"),
    aiSuggested: text("ai_suggested"),
    safeguarding: text("safeguarding"),
    rowHash: text("row_hash").notNull(),
    sourceSheet: text("source_sheet"),
    sourceRow: integer("source_row"),
    importedAt: text("imported_at"),
  },
  (t) => [
    index("idx_action_status_due").on(t.status, t.dueDate),
    index("idx_action_owner").on(t.ownerName),
    index("idx_action_campus_status").on(t.campus, t.status),
    index("idx_action_created").on(t.createdAt),
  ]
);

export const compiledReports = sqliteTable(
  "compiled_reports",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at"),
    reportType: text("report_type"),
    period: text("period"),
    scope: text("scope"),
    generatedBy: text("generated_by"),
    docUrl: text("doc_url"),
    pdfUrl: text("pdf_url"),
    pdfFileId: text("pdf_file_id"),
    version: integer("version"),
    status: text("status"),
    reviewedBy: text("reviewed_by"),
    reviewedOn: text("reviewed_on"),
    sentBy: text("sent_by"),
    sentOn: text("sent_on"),
    docId: text("doc_id"),
    updatedAt: text("updated_at"),
    execSummary: text("exec_summary"),
    strategicReco: text("strategic_reco"),
    rowHash: text("row_hash").notNull(),
    sourceSheet: text("source_sheet"),
    sourceRow: integer("source_row"),
    importedAt: text("imported_at"),
  },
  (t) => [index("idx_compiled_period").on(t.reportType, t.period, t.scope)]
);

export const teachers = sqliteTable(
  "teachers",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    normalizedName: text("normalized_name").notNull(),
    campus: text("campus"),
    section: text("section"),
    medium: text("medium"),
    status: text("status"),
    dateAdded: text("date_added"),
    dateLeft: text("date_left"),
    lastUpdated: text("last_updated"),
    updatedBy: text("updated_by"),
    historyText: text("history_text"),
    mergedIntoId: text("merged_into_id"),
    rowHash: text("row_hash").notNull(),
    sourceSheet: text("source_sheet"),
    sourceRow: integer("source_row"),
    importedAt: text("imported_at"),
  },
  (t) => [
    index("idx_teachers_norm").on(t.normalizedName),
    index("idx_teachers_campus_status").on(t.campus, t.status),
  ]
);

export const observers = sqliteTable(
  "observers",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    normalizedName: text("normalized_name").notNull(),
    title: text("title"),
    campus: text("campus"),
    status: text("status"),
    alsoWrittenAs: text("also_written_as"),
    lessonsObserved: integer("lessons_observed"),
    lastObservation: text("last_observation"),
    updatedAt: text("updated_at"),
    rowHash: text("row_hash").notNull(),
    sourceSheet: text("source_sheet"),
    sourceRow: integer("source_row"),
    importedAt: text("imported_at"),
  },
  (t) => [index("idx_observers_norm").on(t.normalizedName)]
);

export const workplans = sqliteTable(
  "workplans",
  {
    id: text("id").primaryKey(),
    officerName: text("officer_name"),
    officerEmail: text("officer_email"),
    section: text("section"),
    workDate: text("work_date"),
    dayName: text("day_name"),
    location: text("location"),
    campus: text("campus"),
    sectionVisited: text("section_visited"),
    focusNotes: text("focus_notes"),
    source: text("source"),
    fileUrl: text("file_url"),
    fileId: text("file_id"),
    updatedAt: text("updated_at"),
    rowHash: text("row_hash").notNull(),
    sourceSheet: text("source_sheet"),
    sourceRow: integer("source_row"),
    importedAt: text("imported_at"),
  },
  (t) => [index("idx_workplan_date").on(t.workDate, t.officerEmail)]
);

export const analystReports = sqliteTable(
  "analyst_reports",
  {
    id: text("id").primaryKey(),
    uploadedAt: text("uploaded_at"),
    reportType: text("report_type"),
    periodStart: text("period_start"),
    periodEnd: text("period_end"),
    month: text("month"),
    fileName: text("file_name"),
    pdfUrl: text("pdf_url"),
    driveFileId: text("drive_file_id"),
    storedFileId: text("stored_file_id"),
    uploadedBy: text("uploaded_by"),
    uploaderEmail: text("uploader_email"),
    note: text("note"),
    status: text("status"),
    rowHash: text("row_hash").notNull(),
    sourceSheet: text("source_sheet"),
    sourceRow: integer("source_row"),
    importedAt: text("imported_at"),
  },
  (t) => [index("idx_analyst_period").on(t.reportType, t.periodStart, t.month)]
);

export const emAutofillPayloads = sqliteTable("em_autofill_payloads", {
  id: text("id").primaryKey(),
  month: text("month").notNull(),
  updatedAt: text("updated_at"),
  updatedBy: text("updated_by"),
  payloadJson: text("payload_json").notNull(),
  rowHash: text("row_hash").notNull(),
  sourceSheet: text("source_sheet"),
  sourceRow: integer("source_row"),
  importedAt: text("imported_at"),
});

export const aiLogs = sqliteTable(
  "ai_logs",
  {
    id: text("id").primaryKey(),
    timestamp: text("timestamp").notNull(),
    userEmail: text("user_email"),
    reportType: text("report_type"),
    fieldName: text("field_name"),
    result: text("result"),
    promptSizeChars: integer("prompt_size_chars"),
    modelUsed: text("model_used"),
    rowHash: text("row_hash").notNull(),
    sourceSheet: text("source_sheet"),
    sourceRow: integer("source_row"),
    importedAt: text("imported_at"),
  },
  (t) => [index("idx_ailog_user_ts").on(t.userEmail, t.timestamp)]
);

export const verificationRegistry = sqliteTable("verification_registry", {
  verificationNo: text("verification_no").primaryKey(),
  copyType: text("copy_type"),
  dateIssued: text("date_issued"),
  observationDate: text("observation_date"),
  campus: text("campus"),
  section: text("section"),
  teacher: text("teacher"),
  subject: text("subject"),
  className: text("class_name"),
  lessonTitle: text("lesson_title"),
  observerName: text("observer_name"),
  observerTitle: text("observer_title"),
  aggregateScore: text("aggregate_score"),
  percentage: text("percentage"),
  status: text("status"),
  notes: text("notes"),
  downloadCount: integer("download_count"),
  lastDownloaded: text("last_downloaded"),
  rowHash: text("row_hash").notNull(),
  sourceSheet: text("source_sheet"),
  sourceRow: integer("source_row"),
  importedAt: text("imported_at"),
});

export const verificationLogs = sqliteTable(
  "verification_logs",
  {
    id: text("id").primaryKey(),
    timestamp: text("timestamp"),
    checkedBy: text("checked_by"),
    checkerEmail: text("checker_email"),
    inputEntered: text("input_entered"),
    normalizedNo: text("normalized_no"),
    result: text("result"),
    status: text("status"),
    details: text("details"),
    rowHash: text("row_hash").notNull(),
    sourceSheet: text("source_sheet"),
    sourceRow: integer("source_row"),
    importedAt: text("imported_at"),
  },
  (t) => [index("idx_verlog_ts").on(t.timestamp)]
);

// ============================================================================
// 4. Unified Notification Service, Preferences & Delivery Log (Phase 6)
// ============================================================================

export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    userEmail: text("user_email").notNull(),
    userId: text("user_id"),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    link: text("link").notNull(),
    priority: integer("priority").notNull().default(2),
    channelsJson: text("channels_json").notNull().default('["in_app"]'),
    readAt: text("read_at"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("idx_notif_user_created").on(t.userEmail, t.readAt, t.createdAt)]
);

export const notificationPreferences = sqliteTable("notification_preferences", {
  userEmail: text("user_email").primaryKey(),
  inAppEnabled: integer("in_app_enabled", { mode: "boolean" }).notNull().default(true),
  emailEnabled: integer("email_enabled", { mode: "boolean" }).notNull().default(true),
  pushEnabled: integer("push_enabled", { mode: "boolean" }).notNull().default(false),
  digestOnly: integer("digest_only", { mode: "boolean" }).notNull().default(false),
  updatedAt: text("updated_at").notNull(),
});

export const notificationDeliveryLog = sqliteTable(
  "notification_delivery_log",
  {
    id: text("id").primaryKey(),
    dedupeKey: text("dedupe_key").notNull().unique(),
    notificationId: text("notification_id"),
    recipientEmail: text("recipient_email").notNull(),
    channel: text("channel").notNull(), // in_app | email | push
    reminderType: text("reminder_type").notNull(),
    eatDate: text("eat_date").notNull(), // YYYY-MM-DD in Africa/Nairobi
    priority: integer("priority").notNull().default(2), // 1 urgent, 2 normal, 3 digest
    status: text("status").notNull(), // Queued | Sent | Failed | SkippedQuota | DeferredNoMailer
    errorMessage: text("error_message"),
    attempts: integer("attempts").notNull().default(0),
    createdAt: text("created_at").notNull(),
    sentAt: text("sent_at"),
  },
  (t) => [
    index("idx_notif_log_quota").on(t.eatDate, t.channel, t.status),
    index("idx_notif_log_status").on(t.status, t.createdAt),
    index("idx_notif_log_type_created").on(t.reminderType, t.createdAt),
  ]
);

export const pushSubscriptions = sqliteTable("push_subscriptions", {
  id: text("id").primaryKey(),
  userEmail: text("user_email").notNull(),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("user_agent"),
  createdAt: text("created_at").notNull(),
});

// ============================================================================
// 5. Pre-computed Period Rollups (Phase 8 Scalability)
// ============================================================================

export const periodRollups = sqliteTable(
  "period_rollups",
  {
    key: text("key").primaryKey(), // e.g. week:2026-12-12 | month:2026-12
    periodType: text("period_type").notNull(), // week | month
    periodKey: text("period_key").notNull(),
    summaryJson: text("summary_json").notNull(),
    computedAt: text("computed_at").notNull(),
  },
  (t) => [index("idx_rollup_type_key").on(t.periodType, t.periodKey)]
);
