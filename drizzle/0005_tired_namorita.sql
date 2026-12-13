CREATE TABLE `period_rollups` (
	`key` text PRIMARY KEY NOT NULL,
	`period_type` text NOT NULL,
	`period_key` text NOT NULL,
	`summary_json` text NOT NULL,
	`computed_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_rollup_type_key` ON `period_rollups` (`period_type`,`period_key`);--> statement-breakpoint
CREATE INDEX `idx_action_campus_status` ON `action_items` (`campus`,`status`);--> statement-breakpoint
CREATE INDEX `idx_daily_campus_date` ON `daily_reports` (`campus`,`visit_date`);--> statement-breakpoint
CREATE INDEX `idx_obs_campus_date` ON `observations` (`campus`,`observed_date`);--> statement-breakpoint
CREATE INDEX `idx_teachers_campus_status` ON `teachers` (`campus`,`status`);