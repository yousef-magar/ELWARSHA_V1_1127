CREATE TABLE `part_checks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`installation_id` integer NOT NULL,
	`visit_id` integer,
	`answer` text NOT NULL,
	`checked_at` text NOT NULL,
	`mileage` integer NOT NULL,
	FOREIGN KEY (`installation_id`) REFERENCES `part_installations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`visit_id`) REFERENCES `maintenance_visits`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `part_checks_installation_idx` ON `part_checks` (`installation_id`);--> statement-breakpoint
CREATE TABLE `vehicle_catalog` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`brand` text NOT NULL,
	`model` text DEFAULT '' NOT NULL,
	`brand_key` text NOT NULL,
	`model_key` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `catalog_key_idx` ON `vehicle_catalog` (`brand_key`,`model_key`);--> statement-breakpoint
ALTER TABLE `part_installations` ADD `outcome` text;--> statement-breakpoint
ALTER TABLE `part_installations` ADD `ended_at` text;--> statement-breakpoint
ALTER TABLE `part_installations` ADD `ended_mileage` integer;