ALTER TABLE `remote_photo` ADD `thumbhash` text;--> statement-breakpoint
UPDATE `sync_state` SET `cursor_id` = NULL, `cursor_modified` = NULL, `status` = 'idle', `sweep` = 1 WHERE `entity` = 'photo';--> statement-breakpoint
DELETE FROM `sync_seen` WHERE `entity` = 'photo';