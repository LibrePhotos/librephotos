CREATE TABLE `sync_seen` (
	`entity` text NOT NULL,
	`id` text NOT NULL,
	PRIMARY KEY(`entity`, `id`)
);
--> statement-breakpoint
ALTER TABLE `sync_state` ADD `sweep` integer DEFAULT false NOT NULL;