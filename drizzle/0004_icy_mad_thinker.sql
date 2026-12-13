CREATE TABLE `notification_delivery_log` (
	`id` text PRIMARY KEY NOT NULL,
	`dedupe_key` text NOT NULL,
	`notification_id` text,
	`recipient_email` text NOT NULL,
	`channel` text NOT NULL,
	`reminder_type` text NOT NULL,
	`eat_date` text NOT NULL,
	`priority` integer DEFAULT 2 NOT NULL,
	`status` text NOT NULL,
	`error_message` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`sent_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notification_delivery_log_dedupe_key_unique` ON `notification_delivery_log` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX `idx_notif_log_quota` ON `notification_delivery_log` (`eat_date`,`channel`,`status`);--> statement-breakpoint
CREATE INDEX `idx_notif_log_status` ON `notification_delivery_log` (`status`,`created_at`);--> statement-breakpoint
CREATE TABLE `notification_preferences` (
	`user_email` text PRIMARY KEY NOT NULL,
	`in_app_enabled` integer DEFAULT true NOT NULL,
	`email_enabled` integer DEFAULT true NOT NULL,
	`push_enabled` integer DEFAULT false NOT NULL,
	`digest_only` integer DEFAULT false NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_email` text NOT NULL,
	`user_id` text,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`link` text NOT NULL,
	`priority` integer DEFAULT 2 NOT NULL,
	`channels_json` text DEFAULT '["in_app"]' NOT NULL,
	`read_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_notif_user_created` ON `notifications` (`user_email`,`read_at`,`created_at`);--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_email` text NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`user_agent` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_endpoint_unique` ON `push_subscriptions` (`endpoint`);