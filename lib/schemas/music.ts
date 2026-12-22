import { z } from '@/lib/zod';

const trackText = z.string().trim().min(1).max(500);
const trackMetadata = z.object({
	track_name: trackText,
	artist_name: trackText,
	release_name: z.string().trim().max(500).nullish(),
	additional_info: z
		.object({ duration_ms: z.number().int().positive().nullish().catch(null) })
		.nullish(),
});
const liveListen = z.object({ track_metadata: trackMetadata });
const timedListen = liveListen.extend({
	listened_at: z.number().int().min(1_033_410_600).max(8_640_000_000_000),
});

export const panoSubmissionSchema = z.discriminatedUnion('listen_type', [
	z.object({ listen_type: z.literal('playing_now'), payload: z.tuple([liveListen]) }),
	z.object({ listen_type: z.literal('single'), payload: z.tuple([timedListen]) }),
	z.object({ listen_type: z.literal('import'), payload: z.array(timedListen).min(1).max(1000) }),
]);

export type PanoSubmission = z.infer<typeof panoSubmissionSchema>;

export const spotifyOEmbedSchema = z.object({
	provider_name: z.literal('Spotify'),
	thumbnail_url: z.string().trim().min(1).max(2048).nullish(),
});

export const spotifySearchResultSchema = z.object({
	candidates: z
		.array(
			z.object({
				href: z.string().max(2048),
				title: z.string().max(1000),
				artists: z.array(z.string().max(500)).max(25),
				album: z.string().max(1000).nullable(),
			}),
		)
		.max(100),
});
