ALTER TABLE `local_asset` ADD `hidden` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `archived` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `trashed_at` integer;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `screenshot` integer;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `flag_sync` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_local_asset_trashed` ON `local_asset` (`trashed_at`) WHERE trashed_at IS NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_local_asset_flag_sync` ON `local_asset` (`id`) WHERE flag_sync <> 0;--> statement-breakpoint
CREATE INDEX `idx_local_asset_unclassified` ON `local_asset` (`id`) WHERE screenshot IS NULL AND uri IS NOT NULL AND meta_state IN ('done', 'failed');