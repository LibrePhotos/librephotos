CREATE TABLE `local_event` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`start_at` integer NOT NULL,
	`end_at` integer NOT NULL,
	`photo_count` integer NOT NULL,
	`cover_asset_id` text,
	`places` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_local_event_start` ON `local_event` (`start_at`);--> statement-breakpoint
CREATE INDEX `idx_local_event_end` ON `local_event` (`end_at`);--> statement-breakpoint
CREATE TABLE `local_event_build` (
	`start_at` integer PRIMARY KEY NOT NULL,
	`end_at` integer NOT NULL,
	`photo_count` integer NOT NULL,
	`event_id` integer
);
--> statement-breakpoint
CREATE TABLE `local_event_dirty` (
	`at` integer PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER `local_event_dirty_asset_insert` AFTER INSERT ON `local_asset`
WHEN NEW.`taken_at` IS NOT NULL AND NEW.`created_at` IS NOT NULL BEGIN
  INSERT OR IGNORE INTO `local_event_dirty` (`at`) VALUES (NEW.`created_at`);
END;--> statement-breakpoint
CREATE TRIGGER `local_event_dirty_asset_time` AFTER UPDATE OF `taken_at`, `created_at`, `uri` ON `local_asset`
WHEN OLD.`created_at` IS NOT NEW.`created_at` OR (OLD.`taken_at` IS NULL) <> (NEW.`taken_at` IS NULL)
  OR (OLD.`uri` IS NULL) <> (NEW.`uri` IS NULL) BEGIN
  INSERT OR IGNORE INTO `local_event_dirty` (`at`) SELECT OLD.`created_at` WHERE OLD.`taken_at` IS NOT NULL AND OLD.`created_at` IS NOT NULL;
  INSERT OR IGNORE INTO `local_event_dirty` (`at`) SELECT NEW.`created_at` WHERE NEW.`taken_at` IS NOT NULL AND NEW.`created_at` IS NOT NULL;
END;--> statement-breakpoint
CREATE TRIGGER `local_event_dirty_asset_place` AFTER UPDATE OF `place_town`, `place_subregion`, `place_region`, `place_country`, `latitude`, `longitude`, `geocoded_lat`, `geocoded_lon` ON `local_asset`
WHEN NEW.`taken_at` IS NOT NULL AND NEW.`created_at` IS NOT NULL
  AND (OLD.`place_town` IS NOT NEW.`place_town` OR OLD.`place_subregion` IS NOT NEW.`place_subregion`
    OR OLD.`place_region` IS NOT NEW.`place_region` OR OLD.`place_country` IS NOT NEW.`place_country`
    OR OLD.`latitude` IS NOT NEW.`latitude` OR OLD.`longitude` IS NOT NEW.`longitude`
    OR OLD.`geocoded_lat` IS NOT NEW.`geocoded_lat` OR OLD.`geocoded_lon` IS NOT NEW.`geocoded_lon`) BEGIN
  INSERT OR IGNORE INTO `local_event_dirty` (`at`) VALUES (NEW.`created_at`);
END;--> statement-breakpoint
CREATE TRIGGER `local_event_dirty_asset_delete` AFTER DELETE ON `local_asset`
WHEN OLD.`taken_at` IS NOT NULL AND OLD.`created_at` IS NOT NULL BEGIN
  INSERT OR IGNORE INTO `local_event_dirty` (`at`) VALUES (OLD.`created_at`);
END;--> statement-breakpoint
CREATE TRIGGER `local_event_dirty_library_in` AFTER INSERT ON `local_album_asset` BEGIN
  INSERT OR IGNORE INTO `local_event_dirty` (`at`)
  SELECT la.`created_at` FROM `local_asset` la WHERE la.`id` = NEW.`asset_id` AND la.`taken_at` IS NOT NULL AND la.`created_at` IS NOT NULL;
END;--> statement-breakpoint
CREATE TRIGGER `local_event_dirty_library_out` AFTER DELETE ON `local_album_asset` BEGIN
  INSERT OR IGNORE INTO `local_event_dirty` (`at`)
  SELECT la.`created_at` FROM `local_asset` la WHERE la.`id` = OLD.`asset_id` AND la.`taken_at` IS NOT NULL AND la.`created_at` IS NOT NULL;
END;--> statement-breakpoint
CREATE TRIGGER `local_event_dirty_folder_gone` AFTER DELETE ON `local_album`
WHEN OLD.`source` = 'folder' BEGIN
  INSERT OR IGNORE INTO `local_event_dirty` (`at`)
  SELECT la.`created_at` FROM `local_album_asset` laa JOIN `local_asset` la ON la.`id` = laa.`asset_id`
  WHERE laa.`album_id` = OLD.`id` AND la.`taken_at` IS NOT NULL AND la.`created_at` IS NOT NULL;
END;--> statement-breakpoint
INSERT OR IGNORE INTO `local_event_dirty` (`at`)
SELECT `created_at` FROM `local_asset` WHERE `taken_at` IS NOT NULL AND `created_at` IS NOT NULL;
