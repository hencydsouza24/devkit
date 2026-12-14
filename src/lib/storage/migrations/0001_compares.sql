CREATE TABLE `compares` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`left_text` text NOT NULL,
	`right_text` text NOT NULL,
	`left_label` text NOT NULL,
	`right_label` text NOT NULL,
	`view` text NOT NULL,
	`updated_at` integer NOT NULL
);
