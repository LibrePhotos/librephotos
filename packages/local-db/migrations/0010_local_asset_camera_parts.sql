ALTER TABLE `local_asset` ADD `camera_make` text;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `camera_model` text;--> statement-breakpoint
UPDATE `local_asset` SET `meta_state` = 'pending' WHERE `meta_state` = 'done' AND `uri` IS NOT NULL AND `camera` IS NOT NULL;