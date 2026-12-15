CREATE TABLE `music_playback` (
	`id` integer PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`track_key` text NOT NULL,
	`track_name` text NOT NULL,
	`artist_name` text NOT NULL,
	`album_name` text,
	`observed_at` integer NOT NULL,
	`playing_until` integer,
	`last_receipt_at` integer NOT NULL,
	`delivery` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `music_spotify_matches` (
	`track_key` text PRIMARY KEY NOT NULL,
	`spotify_url` text,
	`artwork_url` text,
	`search_status` text NOT NULL,
	`artwork_status` text NOT NULL,
	`issues` text NOT NULL,
	`checked_at` integer,
	`correlation_id` text,
	`retry_at` integer NOT NULL,
	`lease_id` text,
	`lease_until` integer NOT NULL
);
