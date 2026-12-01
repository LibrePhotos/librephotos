CREATE TABLE `photo_edit_base` (
	`photo_id` text PRIMARY KEY NOT NULL,
	`image_hash` text NOT NULL,
	`rating` integer NOT NULL,
	`is_favorite` integer NOT NULL,
	`hidden` integer NOT NULL,
	`archived` integer NOT NULL,
	`in_trashcan` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `outbox` ADD `retries` integer DEFAULT 0 NOT NULL;