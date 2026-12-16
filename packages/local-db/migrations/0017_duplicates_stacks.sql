CREATE TABLE `local_duplicate_dismissal` (
	`group_key` text PRIMARY KEY NOT NULL,
	`dismissed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `local_stack` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`primary_id` text NOT NULL,
	`photo_count` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_local_stack_primary` ON `local_stack` (`primary_id`);--> statement-breakpoint
CREATE TABLE `local_stack_member` (
	`asset_id` text PRIMARY KEY NOT NULL,
	`stack_id` text NOT NULL,
	`position` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_local_stack_member_stack` ON `local_stack_member` (`stack_id`,`position`);--> statement-breakpoint
CREATE TABLE `local_variant` (
	`asset_id` text PRIMARY KEY NOT NULL,
	`main_id` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_local_variant_main` ON `local_variant` (`main_id`);--> statement-breakpoint
ALTER TABLE `local_asset` ADD `md5` text;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `phash` text;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `phash_state` text;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `subsec` text;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `serial_number` text;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `image_number` integer;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `burst_mode` integer;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `continuous_drive` integer;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `sequence_number` integer;--> statement-breakpoint
CREATE INDEX `idx_local_asset_md5` ON `local_asset` (`md5`);--> statement-breakpoint
CREATE INDEX `idx_local_asset_fingerprint_pending` ON `local_asset` (`modified_at`) WHERE (md5 IS NULL AND hash_state IS NULL) OR (phash IS NULL AND phash_state IS NULL AND type IN ('image', 'raw'));--> statement-breakpoint
UPDATE `local_asset` SET `md5` = substr(`hash`, 1, 32) WHERE `hash` IS NOT NULL AND length(`hash`) > 32 AND substr(`hash`, 33) NOT GLOB '*[^0-9]*' AND `uri` IS NOT NULL;--> statement-breakpoint
UPDATE `local_asset` SET `meta_state` = 'pending' WHERE `meta_state` = 'done' AND `uri` IS NOT NULL AND `type` IN ('image', 'raw') AND (`camera_make` LIKE 'canon%' OR `camera_make` LIKE 'panasonic%' OR `camera_make` LIKE 'sony%' OR `camera_make` LIKE 'fujifilm%');
