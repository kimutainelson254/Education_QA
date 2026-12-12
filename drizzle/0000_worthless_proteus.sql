CREATE TABLE `invitations` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`role` text NOT NULL,
	`section` text,
	`section_head` integer DEFAULT false NOT NULL,
	`campus_scope` text,
	`invited_by` text NOT NULL,
	`expires_at` text NOT NULL,
	`accepted_at` text,
	`cancelled_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `phase1_probe_rows` (
	`id` text PRIMARY KEY NOT NULL,
	`note` text NOT NULL,
	`created_by_email` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `queue_probe_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`job_type` text NOT NULL,
	`payload_json` text NOT NULL,
	`status` text NOT NULL,
	`processed_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text NOT NULL,
	`last_seen_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`revoked_at` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`role` text NOT NULL,
	`section` text,
	`section_head` integer DEFAULT false NOT NULL,
	`campus_scope` text,
	`daily_target` integer DEFAULT 3 NOT NULL,
	`status` text DEFAULT 'Active' NOT NULL,
	`revoked_at` text,
	`last_login_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);