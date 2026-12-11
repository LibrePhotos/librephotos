ALTER TABLE `local_asset` ADD `iso` integer;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `aperture` real;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `focal_length` real;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `focal_length_35mm` integer;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `shutter_seconds` real;--> statement-breakpoint
UPDATE `local_asset` SET `meta_state` = 'pending' WHERE `meta_state` = 'done' AND `uri` IS NOT NULL AND ((COALESCE(`type`, 'image') <> 'video' AND (`camera` IS NOT NULL OR `lens` IS NOT NULL)) OR (`type` = 'video' AND `latitude` IS NULL));