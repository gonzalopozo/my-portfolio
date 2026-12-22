CREATE TABLE `experience_logo_operations` (
	`id` text PRIMARY KEY NOT NULL,
	`experience_id` integer NOT NULL,
	`store_origin` text NOT NULL,
	`candidate_url` text,
	`previous_image` text,
	`state` text NOT NULL,
	`created_at` integer NOT NULL,
	`lease_until` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `experience_logo_operations_due` ON `experience_logo_operations` (`state`,`lease_until`,`created_at`);--> statement-breakpoint
ALTER TABLE `experiences` ADD `company_logo_blob_url` text;--> statement-breakpoint
ALTER TABLE `experiences` ADD `company_logo_imported_from` text;