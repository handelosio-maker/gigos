CREATE TABLE `activities` (
	`id` text PRIMARY KEY NOT NULL,
	`gig_id` text NOT NULL,
	`type` text NOT NULL,
	`title` text,
	`body` text,
	`occurred_at` integer NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	FOREIGN KEY (`gig_id`) REFERENCES `gigs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `act_gig_idx` ON `activities` (`gig_id`);--> statement-breakpoint
CREATE TABLE `contacts` (
	`id` text PRIMARY KEY NOT NULL,
	`gig_id` text NOT NULL,
	`name` text,
	`role` text,
	`email` text,
	`linkedin` text,
	FOREIGN KEY (`gig_id`) REFERENCES `gigs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `email_events` (
	`id` text PRIMARY KEY NOT NULL,
	`gmail_message_id` text NOT NULL,
	`thread_id` text,
	`sender` text NOT NULL,
	`subject` text,
	`snippet` text,
	`received_at` integer NOT NULL,
	`direction` text DEFAULT 'inbound' NOT NULL,
	`classification` text,
	`matched_gig_id` text,
	`processed_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `email_events_gmail_message_id_unique` ON `email_events` (`gmail_message_id`);--> statement-breakpoint
CREATE INDEX `email_thread_idx` ON `email_events` (`thread_id`);--> statement-breakpoint
CREATE TABLE `gigs` (
	`id` text PRIMARY KEY NOT NULL,
	`client` text NOT NULL,
	`gig_title` text NOT NULL,
	`platform` text DEFAULT 'scraper' NOT NULL,
	`fit_score` integer,
	`fit_band` text,
	`budget_fit` text DEFAULT 'unknown' NOT NULL,
	`budget` text,
	`rate_type` text,
	`value_amount` integer,
	`location` text,
	`engagement` text,
	`scope` text,
	`proposal_url` text,
	`brief_url` text,
	`status` text DEFAULT 'to_bid' NOT NULL,
	`is_proposal_ready` integer DEFAULT false NOT NULL,
	`pitch_variant` text,
	`proposal_pdf_path` text,
	`proposal_sent_at` integer,
	`first_response_at` integer,
	`won_at` integer,
	`delivered_at` integer,
	`paid_at` integer,
	`last_activity_at` integer,
	`next_action` text,
	`next_action_due` integer,
	`snoozed_until` integer,
	`proposal_grade` text,
	`proposal_graded_at` integer,
	`closed_reason` text,
	`closed_at` integer,
	`notes` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `gig_status_idx` ON `gigs` (`status`);--> statement-breakpoint
CREATE INDEX `gig_platform_idx` ON `gigs` (`platform`);--> statement-breakpoint
CREATE TABLE `proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`gig_id` text,
	`payload` text NOT NULL,
	`source_email_event_id` text NOT NULL,
	`confidence` real DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`resolved_at` integer,
	FOREIGN KEY (`source_email_event_id`) REFERENCES `email_events`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `proposal_status_idx` ON `proposals` (`status`);--> statement-breakpoint
CREATE TABLE `scout_gigs` (
	`id` text PRIMARY KEY NOT NULL,
	`platform` text,
	`title` text,
	`client` text,
	`url` text,
	`score` integer,
	`reason` text,
	`budget_flag` text,
	`first_seen` integer,
	`status` text DEFAULT 'new' NOT NULL,
	`promoted_gig_id` text,
	`brief_text` text,
	`brief_fetched_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `scout_gigs_url_unique` ON `scout_gigs` (`url`);--> statement-breakpoint
CREATE TABLE `sync_state` (
	`id` text PRIMARY KEY NOT NULL,
	`last_cursor` text,
	`last_run_at` integer,
	`stats` text
);
