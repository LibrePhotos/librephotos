ALTER TABLE `local_asset` ADD `place_town` text;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `place_subregion` text;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `place_region` text;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `place_country` text;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `geocoded_lat` real;--> statement-breakpoint
ALTER TABLE `local_asset` ADD `geocoded_lon` real;--> statement-breakpoint
CREATE INDEX `idx_local_asset_place_pending` ON `local_asset` (`id`) WHERE latitude IS NOT geocoded_lat OR longitude IS NOT geocoded_lon;--> statement-breakpoint
CREATE INDEX `idx_local_asset_place` ON `local_asset` (`place_country`,`place_region`,`place_town`) WHERE place_country IS NOT NULL;--> statement-breakpoint
DROP TRIGGER IF EXISTS `local_asset_fts_update`;
--> statement-breakpoint
DROP VIEW IF EXISTS `local_asset_search_terms`;
--> statement-breakpoint
CREATE VIEW `local_asset_search_terms` AS
SELECT la.rowid AS asset_rowid,
       COALESCE(la.name, '')
       || ' ' || CASE la.type WHEN 'raw' THEN 'raw photo' WHEN 'video' THEN 'video movie' ELSE 'photo picture image' END
       || ' ' || COALESCE(la.folder, '')
       || ' ' || COALESCE(
            (SELECT substr(d.day, 1, 4)
                    || ' ' || CASE substr(d.day, 6, 2)
                         WHEN '01' THEN 'january jan' WHEN '02' THEN 'february feb' WHEN '03' THEN 'march mar'
                         WHEN '04' THEN 'april apr' WHEN '05' THEN 'may may' WHEN '06' THEN 'june jun'
                         WHEN '07' THEN 'july jul' WHEN '08' THEN 'august aug' WHEN '09' THEN 'september sep'
                         WHEN '10' THEN 'october oct' WHEN '11' THEN 'november nov' WHEN '12' THEN 'december dec'
                         ELSE '' END
                    || ' ' || substr(d.day, 1, 7) || ' ' || d.day
             FROM (SELECT COALESCE(la.bucket_day,
                                   strftime('%Y-%m-%d', la.created_at / 1000, 'unixepoch', 'localtime')) AS day) d
             WHERE d.day IS NOT NULL),
            '')
       || CASE WHEN la.meta_state = 'done' AND la.taken_at IS NULL THEN ' undated' ELSE '' END
       || ' ' || COALESCE(la.format, '')
       || ' ' || COALESCE(la.camera, '')
       || ' ' || COALESCE(la.lens, '')
       || ' ' || COALESCE(la.caption, '')
       || ' ' || COALESCE(la.keywords, '')
       || ' ' || COALESCE(la.place_town, '')
       || ' ' || COALESCE(la.place_subregion, '')
       || ' ' || COALESCE(la.place_region, '')
       || ' ' || COALESCE(la.place_country, '') AS terms
FROM local_asset la;
--> statement-breakpoint
CREATE TRIGGER `local_asset_fts_update`
AFTER UPDATE OF name, type, folder, bucket_day, created_at, meta_state, taken_at, format, camera, lens, caption, keywords, place_town, place_subregion, place_region, place_country ON `local_asset` BEGIN
  DELETE FROM local_asset_fts WHERE rowid = OLD.rowid;
  INSERT INTO local_asset_fts(rowid, terms)
  SELECT asset_rowid, terms FROM local_asset_search_terms WHERE asset_rowid = NEW.rowid;
END;
