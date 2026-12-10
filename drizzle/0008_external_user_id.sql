ALTER TABLE `principals` RENAME COLUMN `magneto_user_id` TO `external_user_id`;--> statement-breakpoint
DROP INDEX `principals_magneto_user_id_uq`;--> statement-breakpoint
CREATE UNIQUE INDEX `principals_external_user_id_uq` ON `principals` (`external_user_id`);