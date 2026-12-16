CREATE TABLE `local_photo_edit` (
	`id` text PRIMARY KEY NOT NULL,
	`uri` text NOT NULL,
	`detached` integer DEFAULT 0 NOT NULL,
	`recipe` text NOT NULL,
	`history` text NOT NULL,
	`history_cursor` integer NOT NULL,
	`version` integer NOT NULL,
	`width` integer,
	`height` integer,
	`size_bytes` integer NOT NULL,
	`modified_at` integer NOT NULL,
	`md5` text,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_local_photo_edit_shown` ON `local_photo_edit` (`uri`) WHERE detached = 0;--> statement-breakpoint
CREATE INDEX `idx_local_photo_edit_uri` ON `local_photo_edit` (`uri`);--> statement-breakpoint
CREATE INDEX `idx_local_photo_edit_file` ON `local_photo_edit` (`size_bytes`,`modified_at`);
