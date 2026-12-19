CREATE TABLE `local_event` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`start_at` integer NOT NULL,
	`end_at` integer NOT NULL,
	`photo_count` integer NOT NULL,
	`shown_count` integer DEFAULT 0 NOT NULL,
	`cover_asset_id` text,
	`places` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_local_event_start` ON `local_event` (`start_at`);--> statement-breakpoint
CREATE INDEX `idx_local_event_end` ON `local_event` (`end_at`);--> statement-breakpoint
CREATE TABLE `local_event_build` (
	`chain` integer PRIMARY KEY NOT NULL,
	`start_at` integer NOT NULL,
	`end_at` integer NOT NULL,
	`photo_count` integer NOT NULL,
	`shown_count` integer NOT NULL,
	`cover_asset_id` text,
	`first_id` integer,
	`second_id` integer,
	`pick_id` integer,
	`last_id` integer,
	`event_id` integer
);
--> statement-breakpoint
CREATE TABLE `local_event_dirty` (
	`at` integer PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TABLE `local_event_old` (
	`id` integer PRIMARY KEY NOT NULL,
	`start_at` integer NOT NULL,
	`end_at` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_local_event_old_end` ON `local_event_old` (`end_at`);--> statement-breakpoint
CREATE TABLE `local_event_open` (
	`event_id` integer PRIMARY KEY NOT NULL,
	`last_id` integer
);
--> statement-breakpoint
CREATE TABLE `local_event_place` (
	`event_id` integer NOT NULL,
	`name` text NOT NULL,
	`photo_count` integer NOT NULL,
	`first_at` integer NOT NULL,
	PRIMARY KEY(`event_id`, `name`)
);
--> statement-breakpoint
CREATE TABLE `local_event_range` (
	`id` integer PRIMARY KEY NOT NULL,
	`lo` integer NOT NULL,
	`p_at` integer,
	`hold_id` integer,
	`hold_start` integer,
	`hold_end` integer,
	`hold_count` integer,
	`hold_shown` integer,
	`hold_cover` text,
	`hold_open` integer,
	`hold_last` integer,
	`seeded` integer DEFAULT 0 NOT NULL,
	`from_at` integer,
	`count_from` integer,
	`nth_at` integer,
	`cut` integer,
	`hik` integer,
	`stop_at` integer,
	`open_chain` integer,
	`pending` integer DEFAULT 0 NOT NULL,
	`keep_from` integer,
	`mark` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `local_event_read` (
	`at` integer NOT NULL,
	`asset_id` text NOT NULL,
	`town` text,
	`shown` integer NOT NULL,
	`starts` integer NOT NULL,
	`chain` integer NOT NULL,
	PRIMARY KEY(`at`, `asset_id`)
);--> statement-breakpoint
CREATE TRIGGER `local_event_dirty_asset_insert` AFTER INSERT ON `local_asset`
WHEN NEW.`taken_at` IS NOT NULL AND NEW.`created_at` IS NOT NULL BEGIN
  INSERT OR IGNORE INTO `local_event_dirty` (`at`) VALUES (NEW.`created_at`);
END;--> statement-breakpoint
CREATE TRIGGER `local_event_dirty_asset_time` AFTER UPDATE OF `taken_at`, `created_at`, `uri` ON `local_asset`
WHEN OLD.`created_at` IS NOT NEW.`created_at` OR (OLD.`taken_at` IS NULL) <> (NEW.`taken_at` IS NULL)
  OR (OLD.`uri` IS NULL) <> (NEW.`uri` IS NULL) BEGIN
  INSERT OR IGNORE INTO `local_event_dirty` (`at`) SELECT OLD.`created_at` WHERE OLD.`taken_at` IS NOT NULL AND OLD.`created_at` IS NOT NULL;
  INSERT OR IGNORE INTO `local_event_dirty` (`at`) SELECT NEW.`created_at` WHERE NEW.`taken_at` IS NOT NULL AND NEW.`created_at` IS NOT NULL;
  INSERT OR IGNORE INTO `local_event_dirty` (`at`)
  SELECT d.`created_at` FROM `local_asset` d
  WHERE d.`taken_at` IS NOT NULL AND d.`created_at` IS NOT NULL
    AND (d.`id` IN (SELECT v.`asset_id` FROM `local_variant` v WHERE v.`main_id` = NEW.`id`)
      OR d.`id` IN (SELECT m.`asset_id` FROM `local_stack` s JOIN `local_stack_member` m ON m.`stack_id` = s.`id`
                    WHERE s.`primary_id` = NEW.`id` AND m.`asset_id` <> NEW.`id`));
END;--> statement-breakpoint
CREATE TRIGGER `local_event_dirty_asset_place` AFTER UPDATE OF `place_town`, `latitude`, `longitude`, `geocoded_lat`, `geocoded_lon` ON `local_asset`
WHEN NEW.`taken_at` IS NOT NULL AND NEW.`created_at` IS NOT NULL
  AND (CASE WHEN OLD.`latitude` IS NOT NULL AND OLD.`longitude` = OLD.`geocoded_lon`
      AND (OLD.`latitude` = OLD.`geocoded_lat` OR COALESCE(abs(OLD.`geocoded_lat` - 1000 - OLD.`latitude`) < 1e-9, 0))
    THEN OLD.`place_town` END) IS NOT (CASE WHEN NEW.`latitude` IS NOT NULL AND NEW.`longitude` = NEW.`geocoded_lon`
      AND (NEW.`latitude` = NEW.`geocoded_lat` OR COALESCE(abs(NEW.`geocoded_lat` - 1000 - NEW.`latitude`) < 1e-9, 0))
    THEN NEW.`place_town` END) BEGIN
  INSERT OR IGNORE INTO `local_event_dirty` (`at`) VALUES (NEW.`created_at`);
END;--> statement-breakpoint
CREATE TRIGGER `local_event_dirty_asset_shown` AFTER UPDATE OF `hidden`, `trashed_at` ON `local_asset`
WHEN (OLD.`hidden` = 0 AND OLD.`trashed_at` IS NULL) <> (NEW.`hidden` = 0 AND NEW.`trashed_at` IS NULL) BEGIN
  INSERT OR IGNORE INTO `local_event_dirty` (`at`) SELECT NEW.`created_at` WHERE NEW.`taken_at` IS NOT NULL AND NEW.`created_at` IS NOT NULL;
  INSERT OR IGNORE INTO `local_event_dirty` (`at`)
  SELECT d.`created_at` FROM `local_asset` d
  WHERE d.`taken_at` IS NOT NULL AND d.`created_at` IS NOT NULL
    AND (d.`id` IN (SELECT v.`asset_id` FROM `local_variant` v WHERE v.`main_id` = NEW.`id`)
      OR d.`id` IN (SELECT m.`asset_id` FROM `local_stack` s JOIN `local_stack_member` m ON m.`stack_id` = s.`id`
                    WHERE s.`primary_id` = NEW.`id` AND m.`asset_id` <> NEW.`id`));
END;--> statement-breakpoint
CREATE TRIGGER `local_event_dirty_asset_delete` AFTER DELETE ON `local_asset` BEGIN
  INSERT OR IGNORE INTO `local_event_dirty` (`at`) SELECT OLD.`created_at` WHERE OLD.`taken_at` IS NOT NULL AND OLD.`created_at` IS NOT NULL;
  INSERT OR IGNORE INTO `local_event_dirty` (`at`)
  SELECT d.`created_at` FROM `local_asset` d
  WHERE d.`taken_at` IS NOT NULL AND d.`created_at` IS NOT NULL
    AND (d.`id` IN (SELECT v.`asset_id` FROM `local_variant` v WHERE v.`main_id` = OLD.`id`)
      OR d.`id` IN (SELECT m.`asset_id` FROM `local_stack` s JOIN `local_stack_member` m ON m.`stack_id` = s.`id`
                    WHERE s.`primary_id` = OLD.`id` AND m.`asset_id` <> OLD.`id`));
END;--> statement-breakpoint
CREATE TRIGGER `local_event_dirty_library_in` AFTER INSERT ON `local_album_asset` BEGIN
  INSERT OR IGNORE INTO `local_event_dirty` (`at`)
  SELECT la.`created_at` FROM `local_asset` la WHERE la.`id` = NEW.`asset_id` AND la.`taken_at` IS NOT NULL AND la.`created_at` IS NOT NULL;
  INSERT OR IGNORE INTO `local_event_dirty` (`at`)
  SELECT d.`created_at` FROM `local_asset` d
  WHERE d.`taken_at` IS NOT NULL AND d.`created_at` IS NOT NULL
    AND (d.`id` IN (SELECT v.`asset_id` FROM `local_variant` v WHERE v.`main_id` = NEW.`asset_id`)
      OR d.`id` IN (SELECT m.`asset_id` FROM `local_stack` s JOIN `local_stack_member` m ON m.`stack_id` = s.`id`
                    WHERE s.`primary_id` = NEW.`asset_id` AND m.`asset_id` <> NEW.`asset_id`));
END;--> statement-breakpoint
CREATE TRIGGER `local_event_dirty_library_out` AFTER DELETE ON `local_album_asset` BEGIN
  INSERT OR IGNORE INTO `local_event_dirty` (`at`)
  SELECT la.`created_at` FROM `local_asset` la WHERE la.`id` = OLD.`asset_id` AND la.`taken_at` IS NOT NULL AND la.`created_at` IS NOT NULL;
  INSERT OR IGNORE INTO `local_event_dirty` (`at`)
  SELECT d.`created_at` FROM `local_asset` d
  WHERE d.`taken_at` IS NOT NULL AND d.`created_at` IS NOT NULL
    AND (d.`id` IN (SELECT v.`asset_id` FROM `local_variant` v WHERE v.`main_id` = OLD.`asset_id`)
      OR d.`id` IN (SELECT m.`asset_id` FROM `local_stack` s JOIN `local_stack_member` m ON m.`stack_id` = s.`id`
                    WHERE s.`primary_id` = OLD.`asset_id` AND m.`asset_id` <> OLD.`asset_id`));
END;--> statement-breakpoint
CREATE TRIGGER `local_event_dirty_folder_gone` AFTER DELETE ON `local_album`
WHEN OLD.`source` = 'folder' BEGIN
  INSERT OR IGNORE INTO `local_event_dirty` (`at`)
  SELECT la.`created_at` FROM `local_album_asset` laa JOIN `local_asset` la ON la.`id` = laa.`asset_id`
  WHERE laa.`album_id` = OLD.`id` AND la.`taken_at` IS NOT NULL AND la.`created_at` IS NOT NULL;
END;--> statement-breakpoint
CREATE TRIGGER `local_event_dirty_variant_in` AFTER INSERT ON `local_variant` BEGIN
  INSERT OR IGNORE INTO `local_event_dirty` (`at`)
  SELECT la.`created_at` FROM `local_asset` la WHERE la.`id` = NEW.`asset_id` AND la.`taken_at` IS NOT NULL AND la.`created_at` IS NOT NULL;
END;--> statement-breakpoint
CREATE TRIGGER `local_event_dirty_variant_out` AFTER DELETE ON `local_variant` BEGIN
  INSERT OR IGNORE INTO `local_event_dirty` (`at`)
  SELECT la.`created_at` FROM `local_asset` la WHERE la.`id` = OLD.`asset_id` AND la.`taken_at` IS NOT NULL AND la.`created_at` IS NOT NULL;
END;--> statement-breakpoint
CREATE TRIGGER `local_event_dirty_stack_in` AFTER INSERT ON `local_stack_member` BEGIN
  INSERT OR IGNORE INTO `local_event_dirty` (`at`)
  SELECT la.`created_at` FROM `local_asset` la WHERE la.`id` = NEW.`asset_id` AND la.`taken_at` IS NOT NULL AND la.`created_at` IS NOT NULL;
END;--> statement-breakpoint
CREATE TRIGGER `local_event_dirty_stack_out` AFTER DELETE ON `local_stack_member` BEGIN
  INSERT OR IGNORE INTO `local_event_dirty` (`at`)
  SELECT la.`created_at` FROM `local_asset` la WHERE la.`id` = OLD.`asset_id` AND la.`taken_at` IS NOT NULL AND la.`created_at` IS NOT NULL;
END;--> statement-breakpoint
INSERT OR IGNORE INTO `local_event_dirty` (`at`)
SELECT `created_at` FROM `local_asset` WHERE `taken_at` IS NOT NULL AND `created_at` IS NOT NULL;
