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
	`size_bytes` integer,
	`modified_at` integer,
	PRIMARY KEY(`album_id`, `asset_id`)
);
--> statement-breakpoint
CREATE INDEX `idx_local_my_album_asset_asset` ON `local_my_album_asset` (`asset_id`);--> statement-breakpoint
CREATE INDEX `idx_local_my_album_asset_file` ON `local_my_album_asset` (`size_bytes`,`modified_at`);--> statement-breakpoint
CREATE TRIGGER `local_my_album_cover_gone` AFTER DELETE ON `local_my_album_asset` BEGIN
  UPDATE `local_my_album` SET `cover_asset_id` = NULL WHERE `id` = OLD.`album_id` AND `cover_asset_id` = OLD.`asset_id`;
END;--> statement-breakpoint
CREATE TRIGGER `local_my_album_asset_file` AFTER UPDATE OF `size_bytes`, `modified_at` ON `local_asset`
WHEN EXISTS (SELECT 1 FROM `local_my_album_asset` m WHERE m.`asset_id` = NEW.`id`) BEGIN
  UPDATE `local_my_album_asset` SET `size_bytes` = NEW.`size_bytes`, `modified_at` = NEW.`modified_at` WHERE `asset_id` = NEW.`id`;
END;--> statement-breakpoint
CREATE TRIGGER `local_my_album_asset_moved` AFTER DELETE ON `local_album_asset`
WHEN EXISTS (SELECT 1 FROM `local_my_album_asset` m WHERE m.`asset_id` = OLD.`asset_id`)
  AND NOT EXISTS (SELECT 1 FROM `local_album_asset` r WHERE r.`asset_id` = OLD.`asset_id`) BEGIN
  UPDATE `local_my_album` SET `cover_asset_id` = COALESCE((SELECT n.`id` FROM `local_asset` o JOIN `local_asset` n
        ON n.`size_bytes` = o.`size_bytes` AND n.`modified_at` = o.`modified_at` AND n.`id` <> o.`id`
      WHERE o.`id` = OLD.`asset_id` AND n.`uri` IS NOT NULL
        AND (n.`hash` IS NULL OR o.`hash` IS NULL OR n.`hash` = o.`hash`)
        AND EXISTS (SELECT 1 FROM `local_album_asset` r WHERE r.`asset_id` = n.`id`)
      ORDER BY n.`name` IS o.`name` DESC, n.`added_at` DESC, n.`id` LIMIT 1), `cover_asset_id`)
    WHERE `cover_asset_id` = OLD.`asset_id`;
  UPDATE OR IGNORE `local_my_album_asset` SET `asset_id` = COALESCE((SELECT n.`id` FROM `local_asset` o JOIN `local_asset` n
        ON n.`size_bytes` = o.`size_bytes` AND n.`modified_at` = o.`modified_at` AND n.`id` <> o.`id`
      WHERE o.`id` = OLD.`asset_id` AND n.`uri` IS NOT NULL
        AND (n.`hash` IS NULL OR o.`hash` IS NULL OR n.`hash` = o.`hash`)
        AND EXISTS (SELECT 1 FROM `local_album_asset` r WHERE r.`asset_id` = n.`id`)
      ORDER BY n.`name` IS o.`name` DESC, n.`added_at` DESC, n.`id` LIMIT 1), `asset_id`)
    WHERE `asset_id` = OLD.`asset_id`;
  DELETE FROM `local_my_album_asset` WHERE `asset_id` = OLD.`asset_id` AND (SELECT n.`id` FROM `local_asset` o JOIN `local_asset` n
        ON n.`size_bytes` = o.`size_bytes` AND n.`modified_at` = o.`modified_at` AND n.`id` <> o.`id`
      WHERE o.`id` = OLD.`asset_id` AND n.`uri` IS NOT NULL
        AND (n.`hash` IS NULL OR o.`hash` IS NULL OR n.`hash` = o.`hash`)
        AND EXISTS (SELECT 1 FROM `local_album_asset` r WHERE r.`asset_id` = n.`id`)
      ORDER BY n.`name` IS o.`name` DESC, n.`added_at` DESC, n.`id` LIMIT 1) IS NOT NULL;
END;--> statement-breakpoint
CREATE TRIGGER `local_my_album_asset_reused` AFTER INSERT ON `local_asset`
WHEN EXISTS (SELECT 1 FROM `local_my_album_asset` m WHERE m.`asset_id` = NEW.`id`) BEGIN
  UPDATE `local_my_album` SET `cover_asset_id` = NULL
    WHERE `cover_asset_id` = NEW.`id`
      AND EXISTS (SELECT 1 FROM `local_my_album_asset` m WHERE m.`album_id` = `local_my_album`.`id` AND m.`asset_id` = NEW.`id`
                    AND (m.`size_bytes` IS NOT NEW.`size_bytes` OR m.`modified_at` IS NOT NEW.`modified_at`));
  UPDATE OR IGNORE `local_my_album_asset` SET `asset_id` = '~' || `asset_id` || '#' || lower(hex(randomblob(6)))
    WHERE `asset_id` = NEW.`id` AND (`size_bytes` IS NOT NEW.`size_bytes` OR `modified_at` IS NOT NEW.`modified_at`);
  DELETE FROM `local_my_album_asset`
    WHERE `asset_id` = NEW.`id` AND (`size_bytes` IS NOT NEW.`size_bytes` OR `modified_at` IS NOT NEW.`modified_at`);
END;--> statement-breakpoint
CREATE TRIGGER `local_my_album_asset_back` AFTER INSERT ON `local_album_asset`
WHEN NOT EXISTS (SELECT 1 FROM `local_album_asset` r WHERE r.`asset_id` = NEW.`asset_id` AND r.`album_id` <> NEW.`album_id`)
  AND EXISTS (SELECT 1 FROM `local_my_album_asset` m WHERE m.`size_bytes` = (SELECT la.`size_bytes` FROM `local_asset` la WHERE la.`id` = NEW.`asset_id`) AND m.`modified_at` = (SELECT la.`modified_at` FROM `local_asset` la WHERE la.`id` = NEW.`asset_id`) AND m.`asset_id` <> NEW.`asset_id`) BEGIN
  UPDATE `local_my_album` SET `cover_asset_id` = NEW.`asset_id`
    WHERE EXISTS (SELECT 1 FROM `local_my_album_asset` m
                  WHERE m.`album_id` = `local_my_album`.`id` AND m.`asset_id` = `local_my_album`.`cover_asset_id`
                    AND m.`asset_id` <> NEW.`asset_id` AND m.`size_bytes` = (SELECT la.`size_bytes` FROM `local_asset` la WHERE la.`id` = NEW.`asset_id`) AND m.`modified_at` = (SELECT la.`modified_at` FROM `local_asset` la WHERE la.`id` = NEW.`asset_id`)
                    AND NOT EXISTS (SELECT 1 FROM `local_asset` o WHERE o.`id` = m.`asset_id` AND o.`hash` <> (SELECT la.`hash` FROM `local_asset` la WHERE la.`id` = NEW.`asset_id`)) AND NOT EXISTS (SELECT 1 FROM `local_album_asset` r WHERE r.`asset_id` = m.`asset_id`));
  UPDATE OR IGNORE `local_my_album_asset` SET `asset_id` = NEW.`asset_id`
    WHERE `asset_id` <> NEW.`asset_id` AND `size_bytes` = (SELECT la.`size_bytes` FROM `local_asset` la WHERE la.`id` = NEW.`asset_id`) AND `modified_at` = (SELECT la.`modified_at` FROM `local_asset` la WHERE la.`id` = NEW.`asset_id`)
      AND NOT EXISTS (SELECT 1 FROM `local_asset` o WHERE o.`id` = `local_my_album_asset`.`asset_id` AND o.`hash` <> (SELECT la.`hash` FROM `local_asset` la WHERE la.`id` = NEW.`asset_id`)) AND NOT EXISTS (SELECT 1 FROM `local_album_asset` r WHERE r.`asset_id` = `local_my_album_asset`.`asset_id`);
  DELETE FROM `local_my_album_asset`
    WHERE `asset_id` <> NEW.`asset_id` AND `size_bytes` = (SELECT la.`size_bytes` FROM `local_asset` la WHERE la.`id` = NEW.`asset_id`) AND `modified_at` = (SELECT la.`modified_at` FROM `local_asset` la WHERE la.`id` = NEW.`asset_id`)
      AND NOT EXISTS (SELECT 1 FROM `local_asset` o WHERE o.`id` = `local_my_album_asset`.`asset_id` AND o.`hash` <> (SELECT la.`hash` FROM `local_asset` la WHERE la.`id` = NEW.`asset_id`)) AND NOT EXISTS (SELECT 1 FROM `local_album_asset` r WHERE r.`asset_id` = `local_my_album_asset`.`asset_id`);
END;
