CREATE TABLE `local_asset_text` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`asset_id` text NOT NULL,
	`size_bytes` integer,
	`modified_at` integer,
	`text` text NOT NULL,
	`blocks` text NOT NULL,
	`text_area` real NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `local_asset_text_asset_id_unique` ON `local_asset_text` (`asset_id`);--> statement-breakpoint
CREATE TABLE `local_document` (
	`asset_id` text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
ALTER TABLE `local_asset_smart` ADD `text_state` text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE `local_asset_smart` ADD `document_due` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_local_asset_smart_text_pending` ON `local_asset_smart` (`created_at`) WHERE text_state = 'pending' AND shown = 1;--> statement-breakpoint
CREATE INDEX `idx_local_asset_smart_text_retry` ON `local_asset_smart` (`asset_id`) WHERE text_state = 'retry';--> statement-breakpoint
CREATE INDEX `idx_local_asset_smart_document_due` ON `local_asset_smart` (`asset_id`) WHERE document_due > 0;
--> statement-breakpoint
CREATE VIRTUAL TABLE `local_text_fts` USING fts5(text, tokenize = 'unicode61 remove_diacritics 2');
--> statement-breakpoint
CREATE TRIGGER `local_asset_text_insert` AFTER INSERT ON `local_asset_text` BEGIN
  INSERT INTO local_text_fts(rowid, text) VALUES (NEW.seq, NEW.text);
END;
--> statement-breakpoint
CREATE TRIGGER `local_asset_text_delete` AFTER DELETE ON `local_asset_text` BEGIN
  DELETE FROM local_text_fts WHERE rowid = OLD.seq;
END;
--> statement-breakpoint
UPDATE `local_asset_smart` SET text_state = 'skipped'
WHERE EXISTS (SELECT 1 FROM local_asset la WHERE la.id = local_asset_smart.asset_id AND la.type = 'video');
--> statement-breakpoint
UPDATE `local_asset_smart` SET document_due = 1 WHERE asset_id IN (SELECT h.asset_id FROM local_asset_thing h);
--> statement-breakpoint
DROP TRIGGER `local_asset_smart_join`;
--> statement-breakpoint
CREATE TRIGGER `local_asset_smart_join` AFTER INSERT ON `local_album_asset`
WHEN EXISTS (SELECT 1 FROM local_album l WHERE l.id = NEW.album_id AND l.source = 'folder') BEGIN
  INSERT OR IGNORE INTO local_asset_smart (asset_id, state, created_at, shown, text_state)
  SELECT la.id, 'pending', la.created_at, la.hidden = 0 AND la.trashed_at IS NULL,
         CASE WHEN la.type IS 'video' THEN 'skipped' ELSE 'pending' END
  FROM local_asset la WHERE la.id = NEW.asset_id;
END;
--> statement-breakpoint
DROP TRIGGER `local_asset_smart_leave`;
--> statement-breakpoint
CREATE TRIGGER `local_asset_smart_leave` AFTER DELETE ON `local_album_asset`
WHEN EXISTS (SELECT 1 FROM local_asset_smart s WHERE s.asset_id = OLD.asset_id)
 AND NOT EXISTS (SELECT 1 FROM local_album_asset laa JOIN local_album l ON l.id = laa.album_id
                 WHERE laa.asset_id = OLD.asset_id AND l.source = 'folder') BEGIN
  DELETE FROM local_asset_smart WHERE asset_id = OLD.asset_id;
  DELETE FROM local_asset_embedding WHERE asset_id = OLD.asset_id;
  DELETE FROM local_asset_thing WHERE asset_id = OLD.asset_id;
  DELETE FROM local_asset_text WHERE asset_id = OLD.asset_id;
  DELETE FROM local_document WHERE asset_id = OLD.asset_id;
END;
--> statement-breakpoint
DROP TRIGGER `local_asset_smart_delete`;
--> statement-breakpoint
CREATE TRIGGER `local_asset_smart_delete` AFTER DELETE ON `local_asset` BEGIN
  DELETE FROM local_asset_smart WHERE asset_id = OLD.id;
  DELETE FROM local_asset_embedding WHERE asset_id = OLD.id;
  DELETE FROM local_asset_thing WHERE asset_id = OLD.id;
  DELETE FROM local_asset_text WHERE asset_id = OLD.id;
  DELETE FROM local_document WHERE asset_id = OLD.id;
END;
--> statement-breakpoint
CREATE TRIGGER `local_asset_text_file` AFTER UPDATE OF `size_bytes`, `modified_at` ON `local_asset`
WHEN NEW.size_bytes IS NOT OLD.size_bytes OR NEW.modified_at IS NOT OLD.modified_at BEGIN
  UPDATE local_asset_smart SET text_state = 'pending' WHERE asset_id = NEW.id AND text_state IN ('done', 'failed', 'retry');
END;
--> statement-breakpoint
CREATE TRIGGER `local_asset_text_type` AFTER UPDATE OF `type` ON `local_asset`
WHEN (NEW.type IS 'video') <> (OLD.type IS 'video') BEGIN
  UPDATE local_asset_smart SET text_state = CASE WHEN NEW.type IS 'video' THEN 'skipped' ELSE 'pending' END,
                               document_due = document_due + 1 WHERE asset_id = NEW.id;
  DELETE FROM local_asset_text WHERE asset_id = NEW.id;
END;
