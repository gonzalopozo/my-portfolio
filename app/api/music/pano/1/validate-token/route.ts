import { hasPanoToken } from '@/lib/pano-playback';

export function GET(request: Request) {
	const valid = hasPanoToken(request.headers.get('authorization'));
	return Response.json(
		{ valid, user_name: valid ? 'portfolio' : null },
		{ status: valid ? 200 : 401, headers: { 'Cache-Control': 'no-store' } },
	);
}
