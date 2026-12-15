import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { MusicIssue, MusicOperationStatus } from '@/lib/music-status';

export const musicPlayback = sqliteTable('music_playback', {
	id: integer().primaryKey(),
	revision: integer().notNull(),
	trackKey: text().notNull(),
	trackName: text().notNull(),
	artistName: text().notNull(),
	albumName: text(),
	observedAt: integer().notNull(),
	playingUntil: integer(),
	lastReceiptAt: integer().notNull(),
	delivery: text({ enum: ['pending', 'success', 'failed', 'skipped'] }).notNull(),
});

export const musicSpotifyMatches = sqliteTable('music_spotify_matches', {
	trackKey: text().primaryKey().notNull(),
	spotifyUrl: text(),
	artworkUrl: text(),
	searchStatus: text().$type<MusicOperationStatus>().notNull(),
	artworkStatus: text().$type<MusicOperationStatus>().notNull(),
	issues: text({ mode: 'json' }).$type<MusicIssue[]>().notNull(),
	checkedAt: integer(),
	correlationId: text(),
	retryAt: integer().notNull(),
	leaseId: text(),
	leaseUntil: integer().notNull(),
});
