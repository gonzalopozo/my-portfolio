ALTER TABLE `projects` ADD `og_image_blur_data_url` text;
--> statement-breakpoint
-- Older deployments can still change image URLs without supplying a new preview.
CREATE TRIGGER `projects_clear_stale_image_blur`
AFTER UPDATE OF `og_image_url` ON `projects`
WHEN NEW.og_image_url IS NOT OLD.og_image_url AND NEW.og_image_blur_data_url IS NOT NULL
BEGIN
	UPDATE `projects` SET `og_image_blur_data_url` = NULL WHERE `id` = NEW.id;
END;
