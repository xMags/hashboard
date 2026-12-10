ALTER TABLE `principals` ADD `magneto_user_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `principals_magneto_user_id_uq` ON `principals` (`magneto_user_id`);