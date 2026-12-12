CREATE TABLE `action_items` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text,
	`officer_name` text,
	`officer_email` text,
	`week_start` text,
	`week_end` text,
	`category` text,
	`issue` text,
	`action_plan` text,
	`status` text,
	`closed_on` text,
	`owner_name` text,
	`due_date` text,
	`priority` text,
	`last_updated` text,
	`escalated` text,
	`closure_note` text,
	`campus` text,
	`issue_title` text,
	`action_title` text,
	`source_type` text,
	`source_ref` text,
	`ai_suggested` text,
	`safeguarding` text,
	`row_hash` text NOT NULL,
	`source_sheet` text,
	`source_row` integer,
	`imported_at` text
);
--> statement-breakpoint
CREATE INDEX `idx_action_status_due` ON `action_items` (`status`,`due_date`);--> statement-breakpoint
CREATE INDEX `idx_action_owner` ON `action_items` (`owner_name`);--> statement-breakpoint
CREATE TABLE `ai_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`timestamp` text NOT NULL,
	`user_email` text,
	`report_type` text,
	`field_name` text,
	`result` text,
	`prompt_size_chars` integer,
	`model_used` text,
	`row_hash` text NOT NULL,
	`source_sheet` text,
	`source_row` integer,
	`imported_at` text
);
--> statement-breakpoint
CREATE INDEX `idx_ailog_user_ts` ON `ai_logs` (`user_email`,`timestamp`);--> statement-breakpoint
CREATE TABLE `analyst_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`uploaded_at` text,
	`report_type` text,
	`period_start` text,
	`period_end` text,
	`month` text,
	`file_name` text,
	`pdf_url` text,
	`drive_file_id` text,
	`stored_file_id` text,
	`uploaded_by` text,
	`uploader_email` text,
	`note` text,
	`status` text,
	`row_hash` text NOT NULL,
	`source_sheet` text,
	`source_row` integer,
	`imported_at` text
);
--> statement-breakpoint
CREATE INDEX `idx_analyst_period` ON `analyst_reports` (`report_type`,`period_start`,`month`);--> statement-breakpoint
CREATE TABLE `app_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value_json` text NOT NULL,
	`updated_by` text,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_user_id` text,
	`actor_email` text,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`old_value_json` text,
	`new_value_json` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_audit_created` ON `audit_logs` (`created_at`);--> statement-breakpoint
CREATE TABLE `compiled_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text,
	`report_type` text,
	`period` text,
	`scope` text,
	`generated_by` text,
	`doc_url` text,
	`pdf_url` text,
	`pdf_file_id` text,
	`version` integer,
	`status` text,
	`reviewed_by` text,
	`reviewed_on` text,
	`sent_by` text,
	`sent_on` text,
	`doc_id` text,
	`updated_at` text,
	`exec_summary` text,
	`strategic_reco` text,
	`row_hash` text NOT NULL,
	`source_sheet` text,
	`source_row` integer,
	`imported_at` text
);
--> statement-breakpoint
CREATE INDEX `idx_compiled_period` ON `compiled_reports` (`report_type`,`period`,`scope`);--> statement-breakpoint
CREATE TABLE `daily_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`submitted_at` text,
	`officer_name` text,
	`section` text,
	`campus` text,
	`section_visited` text,
	`visit_date` text,
	`reporting_time` text,
	`late_buses_count` integer,
	`arrival_comments` text,
	`routine_type` text,
	`routine_start` text,
	`routine_end` text,
	`lessons_began` text,
	`routine_comments` text,
	`cleanliness` text,
	`environment_comments` text,
	`snack_supervised` text,
	`lunch_supervised` text,
	`home_time_supervised` text,
	`breaks_comments` text,
	`school_activity` text,
	`activity_details` text,
	`fewer_lessons_reason` text,
	`general_notes` text,
	`officer_email` text,
	`lessons_observed` integer,
	`teachers_observed_text` text,
	`rubric_links_text` text,
	`book_scrutiny` text,
	`book_scrutiny_notes` text,
	`lesson_plans_rating` text,
	`lesson_plans_notes` text,
	`syllabus_coverage` text,
	`syllabus_notes` text,
	`follow_up_rating` text,
	`follow_up_notes` text,
	`red_flags` text,
	`green_flags` text,
	`pdf_url` text,
	`pdf_file_id` text,
	`teachers_absent_text` text,
	`late_buses_text` text,
	`is_non_observation` integer DEFAULT false NOT NULL,
	`row_hash` text NOT NULL,
	`source_sheet` text,
	`source_row` integer,
	`imported_at` text
);
--> statement-breakpoint
CREATE INDEX `idx_daily_date` ON `daily_reports` (`visit_date`);--> statement-breakpoint
CREATE INDEX `idx_daily_officer` ON `daily_reports` (`officer_email`,`visit_date`);--> statement-breakpoint
CREATE TABLE `em_autofill_payloads` (
	`id` text PRIMARY KEY NOT NULL,
	`month` text NOT NULL,
	`updated_at` text,
	`updated_by` text,
	`payload_json` text NOT NULL,
	`row_hash` text NOT NULL,
	`source_sheet` text,
	`source_row` integer,
	`imported_at` text
);
--> statement-breakpoint
CREATE TABLE `import_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`mode` text NOT NULL,
	`triggered_by` text NOT NULL,
	`status` text NOT NULL,
	`summary_json` text NOT NULL,
	`comparison_json` text NOT NULL,
	`started_at` text NOT NULL,
	`finished_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_import_started` ON `import_runs` (`started_at`);--> statement-breakpoint
CREATE TABLE `monthly_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`submitted_at` text,
	`officer_name` text,
	`section` text,
	`month` text,
	`weeks_included` text,
	`lessons_observed` integer,
	`avg_score` real,
	`late_buses` integer,
	`overview` text,
	`key_issues` text,
	`actions_status` text,
	`training` text,
	`pacing_curriculum` text,
	`commendations` text,
	`priorities_next_month` text,
	`officer_email` text,
	`pdf_url` text,
	`pdf_file_id` text,
	`status` text,
	`row_hash` text NOT NULL,
	`source_sheet` text,
	`source_row` integer,
	`imported_at` text
);
--> statement-breakpoint
CREATE INDEX `idx_monthly_period` ON `monthly_reports` (`month`,`officer_email`);--> statement-breakpoint
CREATE TABLE `observation_details` (
	`id` text PRIMARY KEY NOT NULL,
	`observation_id` text NOT NULL,
	`observed_date` text,
	`campus` text,
	`section` text,
	`teacher_name` text,
	`observation_type` text,
	`observer_name` text,
	`domain` text,
	`indicator` text,
	`score` real,
	`status` text,
	`remark` text,
	`subject` text,
	`class_name` text,
	`lesson_title` text,
	`learners_count` integer,
	`row_hash` text NOT NULL,
	`source_sheet` text,
	`source_row` integer,
	`imported_at` text
);
--> statement-breakpoint
CREATE INDEX `idx_obsdet_obs_id` ON `observation_details` (`observation_id`);--> statement-breakpoint
CREATE TABLE `observations` (
	`id` text PRIMARY KEY NOT NULL,
	`submitted_at` text,
	`campus` text,
	`section` text,
	`teacher_name` text,
	`rubric` text,
	`observation_type` text,
	`observed_date` text,
	`time_in` text,
	`time_out` text,
	`observer_name` text,
	`observer_title` text,
	`score_earned` real,
	`score_possible` real,
	`percentage` real,
	`indicators_rated` integer,
	`indicators_excluded` integer,
	`indicators_not_rated` integer,
	`general_remarks` text,
	`subject` text,
	`class_name` text,
	`lesson_title` text,
	`learners_count` integer,
	`rubric_pdf_url` text,
	`rubric_pdf_file_id` text,
	`row_hash` text NOT NULL,
	`source_sheet` text,
	`source_row` integer,
	`imported_at` text
);
--> statement-breakpoint
CREATE INDEX `idx_obs_date` ON `observations` (`observed_date`);--> statement-breakpoint
CREATE INDEX `idx_obs_campus` ON `observations` (`campus`,`section`);--> statement-breakpoint
CREATE INDEX `idx_obs_teacher` ON `observations` (`teacher_name`);--> statement-breakpoint
CREATE INDEX `idx_obs_observer` ON `observations` (`observer_name`);--> statement-breakpoint
CREATE TABLE `observer_tracking_legacy` (
	`id` text PRIMARY KEY NOT NULL,
	`observer_name` text,
	`observed_date` text,
	`campus` text,
	`section` text,
	`teacher_observed` text,
	`observation_type` text,
	`percentage` real,
	`row_hash` text NOT NULL,
	`source_sheet` text,
	`source_row` integer,
	`imported_at` text
);
--> statement-breakpoint
CREATE INDEX `idx_trk_leg_date` ON `observer_tracking_legacy` (`observed_date`);--> statement-breakpoint
CREATE TABLE `observers` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`normalized_name` text NOT NULL,
	`title` text,
	`campus` text,
	`status` text,
	`also_written_as` text,
	`lessons_observed` integer,
	`last_observation` text,
	`updated_at` text,
	`row_hash` text NOT NULL,
	`source_sheet` text,
	`source_row` integer,
	`imported_at` text
);
--> statement-breakpoint
CREATE INDEX `idx_observers_norm` ON `observers` (`normalized_name`);--> statement-breakpoint
CREATE TABLE `teachers` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`normalized_name` text NOT NULL,
	`campus` text,
	`section` text,
	`status` text,
	`date_added` text,
	`date_left` text,
	`last_updated` text,
	`updated_by` text,
	`history_text` text,
	`merged_into_id` text,
	`row_hash` text NOT NULL,
	`source_sheet` text,
	`source_row` integer,
	`imported_at` text
);
--> statement-breakpoint
CREATE INDEX `idx_teachers_norm` ON `teachers` (`normalized_name`);--> statement-breakpoint
CREATE TABLE `verification_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`timestamp` text,
	`checked_by` text,
	`checker_email` text,
	`input_entered` text,
	`normalized_no` text,
	`result` text,
	`status` text,
	`details` text,
	`row_hash` text NOT NULL,
	`source_sheet` text,
	`source_row` integer,
	`imported_at` text
);
--> statement-breakpoint
CREATE INDEX `idx_verlog_ts` ON `verification_logs` (`timestamp`);--> statement-breakpoint
CREATE TABLE `verification_registry` (
	`verification_no` text PRIMARY KEY NOT NULL,
	`copy_type` text,
	`date_issued` text,
	`observation_date` text,
	`campus` text,
	`section` text,
	`teacher` text,
	`subject` text,
	`class_name` text,
	`lesson_title` text,
	`observer_name` text,
	`observer_title` text,
	`aggregate_score` text,
	`percentage` text,
	`status` text,
	`notes` text,
	`download_count` integer,
	`last_downloaded` text,
	`row_hash` text NOT NULL,
	`source_sheet` text,
	`source_row` integer,
	`imported_at` text
);
--> statement-breakpoint
CREATE TABLE `weekly_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`submitted_at` text,
	`officer_name` text,
	`section` text,
	`week_start` text,
	`week_end` text,
	`lessons_observed` integer,
	`avg_score` real,
	`late_buses` integer,
	`operational_overview` text,
	`safety_issue` text,
	`safety_action` text,
	`academic_issue` text,
	`academic_action` text,
	`curriculum_issue` text,
	`curriculum_action` text,
	`systemic_weaknesses` text,
	`training_conducted` text,
	`recommendations` text,
	`pacing_curriculum` text,
	`commendations` text,
	`officer_email` text,
	`days_reported` integer,
	`red_flags` text,
	`green_flags` text,
	`actions_closed` integer,
	`pdf_url` text,
	`pdf_file_id` text,
	`status` text,
	`staffing_issue` text,
	`staffing_action` text,
	`report_mode` text,
	`row_hash` text NOT NULL,
	`source_sheet` text,
	`source_row` integer,
	`imported_at` text
);
--> statement-breakpoint
CREATE INDEX `idx_weekly_period` ON `weekly_reports` (`week_start`,`officer_email`);--> statement-breakpoint
CREATE TABLE `workplan_month_activities` (
	`id` text PRIMARY KEY NOT NULL,
	`month` text NOT NULL,
	`activity_type` text NOT NULL,
	`label` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`campus` text,
	`notes` text,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `workplans` (
	`id` text PRIMARY KEY NOT NULL,
	`officer_name` text,
	`officer_email` text,
	`section` text,
	`work_date` text,
	`day_name` text,
	`location` text,
	`campus` text,
	`section_visited` text,
	`focus_notes` text,
	`source` text,
	`file_url` text,
	`file_id` text,
	`updated_at` text,
	`row_hash` text NOT NULL,
	`source_sheet` text,
	`source_row` integer,
	`imported_at` text
);
--> statement-breakpoint
CREATE INDEX `idx_workplan_date` ON `workplans` (`work_date`,`officer_email`);