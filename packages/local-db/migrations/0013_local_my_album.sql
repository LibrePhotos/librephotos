CREATE TABLE `local_my_album` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`title_key` text NOT NULL,
	`cover_asset_id` text,
	`created_at` integer NOT NULL,
	`modified_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_local_my_album_title_key` ON `local_my_album` (`title_key`);--> statement-breakpoint
CREATE TABLE `local_my_album_asset` (
	`album_id` integer NOT NULL,
	`asset_id` text NOT NULL,
	`added_at` integer NOT NULL,
	PRIMARY KEY(`album_id`, `asset_id`)
);
--> statement-breakpoint
CREATE INDEX `idx_local_my_album_asset_asset` ON `local_my_album_asset` (`asset_id`);--> statement-breakpoint
CREATE TRIGGER `local_my_album_asset_gone` AFTER DELETE ON `local_asset` BEGIN
  DELETE FROM `local_my_album_asset` WHERE `asset_id` = OLD.`id`;
END;--> statement-breakpoint
CREATE TRIGGER `local_my_album_cover_gone` AFTER DELETE ON `local_my_album_asset` BEGIN
  UPDATE `local_my_album` SET `cover_asset_id` = NULL WHERE `id` = OLD.`album_id` AND `cover_asset_id` = OLD.`asset_id`;
END;