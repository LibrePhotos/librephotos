CREATE TABLE `local_asset_embedding` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`asset_id` text NOT NULL,
	`model` text NOT NULL,
	`size_bytes` integer,
	`modified_at` integer,
	`embedding` blob NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `local_asset_embedding_asset_id_unique` ON `local_asset_embedding` (`asset_id`);--> statement-breakpoint
CREATE TABLE `local_asset_smart` (
	`asset_id` text PRIMARY KEY NOT NULL,
	`state` text DEFAULT 'pending' NOT NULL,
	`created_at` integer,
	`shown` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_local_asset_smart_pending` ON `local_asset_smart` (`created_at`) WHERE state = 'pending' AND shown = 1;--> statement-breakpoint
CREATE INDEX `idx_local_asset_smart_retry` ON `local_asset_smart` (`asset_id`) WHERE state = 'retry';--> statement-breakpoint
CREATE INDEX `idx_local_asset_smart_unshown` ON `local_asset_smart` (`asset_id`) WHERE shown = 0;--> statement-breakpoint
CREATE TABLE `local_asset_thing` (
	`asset_id` text NOT NULL,
	`position` integer NOT NULL,
	`thing` text NOT NULL,
	`created_at` integer,
	PRIMARY KEY(`asset_id`, `position`)
);
--> statement-breakpoint
CREATE INDEX `idx_local_asset_thing_thing` ON `local_asset_thing` (`thing`,`created_at`,`asset_id`);--> statement-breakpoint
INSERT INTO `local_asset_smart` (asset_id, state, created_at, shown)
SELECT la.id, 'pending', la.created_at, la.hidden = 0 AND la.trashed_at IS NULL
FROM local_asset la
WHERE EXISTS (SELECT 1 FROM local_album_asset laa JOIN local_album l ON l.id = laa.album_id
              WHERE laa.asset_id = la.id AND l.source = 'folder');
--> statement-breakpoint
CREATE TRIGGER `local_asset_smart_join` AFTER INSERT ON `local_album_asset`
WHEN EXISTS (SELECT 1 FROM local_album l WHERE l.id = NEW.album_id AND l.source = 'folder') BEGIN
  INSERT OR IGNORE INTO local_asset_smart (asset_id, state, created_at, shown)
  SELECT la.id, 'pending', la.created_at, la.hidden = 0 AND la.trashed_at IS NULL
  FROM local_asset la WHERE la.id = NEW.asset_id;
END;
--> statement-breakpoint
CREATE TRIGGER `local_asset_smart_leave` AFTER DELETE ON `local_album_asset`
WHEN EXISTS (SELECT 1 FROM local_asset_smart s WHERE s.asset_id = OLD.asset_id)
 AND NOT EXISTS (SELECT 1 FROM local_album_asset laa JOIN local_album l ON l.id = laa.album_id
                 WHERE laa.asset_id = OLD.asset_id AND l.source = 'folder') BEGIN
  DELETE FROM local_asset_smart WHERE asset_id = OLD.asset_id;
  DELETE FROM local_asset_embedding WHERE asset_id = OLD.asset_id;
  DELETE FROM local_asset_thing WHERE asset_id = OLD.asset_id;
END;
--> statement-breakpoint
CREATE TRIGGER `local_asset_smart_delete` AFTER DELETE ON `local_asset` BEGIN
  DELETE FROM local_asset_smart WHERE asset_id = OLD.id;
  DELETE FROM local_asset_embedding WHERE asset_id = OLD.id;
  DELETE FROM local_asset_thing WHERE asset_id = OLD.id;
END;
--> statement-breakpoint
CREATE TRIGGER `local_asset_smart_file` AFTER UPDATE OF `size_bytes`, `modified_at` ON `local_asset`
WHEN NEW.size_bytes IS NOT OLD.size_bytes OR NEW.modified_at IS NOT OLD.modified_at BEGIN
  UPDATE local_asset_smart SET state = 'pending' WHERE asset_id = NEW.id AND state <> 'pending';
END;
--> statement-breakpoint
CREATE TRIGGER `local_asset_smart_time` AFTER UPDATE OF `created_at` ON `local_asset`
WHEN NEW.created_at IS NOT OLD.created_at BEGIN
  UPDATE local_asset_smart SET created_at = NEW.created_at WHERE asset_id = NEW.id;
  UPDATE local_asset_thing SET created_at = NEW.created_at WHERE asset_id = NEW.id;
END;
--> statement-breakpoint
CREATE TRIGGER `local_asset_smart_shown` AFTER UPDATE OF `hidden`, `trashed_at` ON `local_asset`
WHEN (NEW.hidden = 0 AND NEW.trashed_at IS NULL) <> (OLD.hidden = 0 AND OLD.trashed_at IS NULL) BEGIN
  UPDATE local_asset_smart SET shown = NEW.hidden = 0 AND NEW.trashed_at IS NULL WHERE asset_id = NEW.id;
END;
