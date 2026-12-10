CREATE TABLE `instance_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`registration_enabled` integer DEFAULT false NOT NULL,
	`invite_only` integer DEFAULT false NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "instance_settings_single_row_ck" CHECK("instance_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE `invites` (
	`id` text PRIMARY KEY NOT NULL,
	`code_hash` text NOT NULL,
	`created_by` text NOT NULL,
	`expires_at` integer,
	`used_by` text,
	`used_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `principals`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`used_by`) REFERENCES `principals`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invites_code_hash_uq` ON `invites` (`code_hash`);--> statement-breakpoint
CREATE TABLE `local_credentials` (
	`principal_id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`password_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`principal_id`) REFERENCES `principals`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `local_credentials_username_uq` ON `local_credentials` (`username`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_principals` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`display_name` text NOT NULL,
	`email` text,
	`oidc_subject` text,
	`owner_id` text,
	`role` text DEFAULT 'user' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `principals`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "principals_agent_owner_ck" CHECK(("__new_principals"."kind" = 'human' AND "__new_principals"."owner_id" IS NULL) OR ("__new_principals"."kind" = 'agent' AND "__new_principals"."owner_id" IS NOT NULL)),
	CONSTRAINT "principals_role_ck" CHECK("__new_principals"."role" IN ('user', 'admin', 'super')),
	CONSTRAINT "principals_agent_role_ck" CHECK("__new_principals"."kind" = 'human' OR "__new_principals"."role" = 'user')
);
--> statement-breakpoint
INSERT INTO `__new_principals`("id", "kind", "display_name", "email", "oidc_subject", "owner_id", "role", "created_at") SELECT "id", "kind", "display_name", "email", "oidc_subject", "owner_id", 'user', "created_at" FROM `principals`;--> statement-breakpoint
DROP TABLE `principals`;--> statement-breakpoint
ALTER TABLE `__new_principals` RENAME TO `principals`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `principals_oidc_subject_uq` ON `principals` (`oidc_subject`);--> statement-breakpoint
INSERT INTO `instance_settings` ("id", "updated_at") VALUES (1, CAST(strftime('%s', 'now') AS INTEGER) * 1000);--> statement-breakpoint
UPDATE `principals` SET `role` = 'super' WHERE `id` = (SELECT `id` FROM `principals` WHERE `kind` = 'human' ORDER BY `created_at`, `id` LIMIT 1);