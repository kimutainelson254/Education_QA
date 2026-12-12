ALTER TABLE `invitations` ADD `daily_target` integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE `invitations` ADD `token_hash` text;--> statement-breakpoint
ALTER TABLE `sessions` ADD `user_agent` text;--> statement-breakpoint
ALTER TABLE `sessions` ADD `ip_hint` text;