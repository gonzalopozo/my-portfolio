import { z } from '@/lib/zod';

const text = z.string().trim().min(1).max(1000);
const url = z.string().max(2048).nullish();
const releaseId = z.uuid().nullish().catch(undefined);

const listenBrainzListenSchema = z.object({
	listened_at: z.number().int().nonnegative().max(8_640_000_000_000).optional(),
	track_metadata: z.object({
		track_name: text,
		artist_name: text.nullish().catch(undefined),
		release_name: text.nullish().catch(undefined),
		additional_info: z
			.object({
				spotify_id: url,
				origin_url: url,
				release_mbid: releaseId,
			})
			.nullish(),
		mbid_mapping: z
			.object({
				caa_release_mbid: releaseId,
				release_mbid: releaseId,
				url_rels: z.array(z.object({ url })).nullish(),
			})
			.nullish(),
	}),
});

export type ListenBrainzListen = z.infer<typeof listenBrainzListenSchema>;

export const listenBrainzResponseSchema = z.object({
	payload: z.object({ listens: z.array(listenBrainzListenSchema).max(1) }),
});

export const spotifyOEmbedSchema = z.object({
	provider_name: z.literal('Spotify'),
	thumbnail_url: z.string().trim().min(1).max(2048).nullish(),
});
