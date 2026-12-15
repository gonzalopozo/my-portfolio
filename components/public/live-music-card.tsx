'use client';

import { useEffect, useState } from 'react';
import { LastTrackGridItemContent } from '@/components/public/last-track-grid-item-content';
import { subscribeToLiveMusic } from '@/lib/music-connection';
import type { MusicPublicState } from '@/lib/music-public-state';

export function LiveMusicCard({
	initialState,
	enabled,
	realtime,
}: {
	initialState: MusicPublicState;
	enabled: boolean;
	realtime: boolean;
}) {
	const [received, setReceived] = useState(initialState);
	const [expiredRevision, setExpiredRevision] = useState<number>();
	const state = received.revision >= initialState.revision ? received : initialState;
	const { track, playingUntil, revision } = state;

	useEffect(() => {
		if (!track?.isOnline || playingUntil === null) return;
		const expire = () => setExpiredRevision(revision);
		const timer = setTimeout(expire, Math.max(0, playingUntil - Date.now()));
		return () => clearTimeout(timer);
	}, [track?.isOnline, playingUntil, revision]);

	useEffect(() => {
		if (!enabled) return;
		return subscribeToLiveMusic(realtime, (snapshot) => {
			setReceived((current) => (snapshot.revision >= current.revision ? snapshot : current));
		});
	}, [enabled, realtime]);

	return (
		<LastTrackGridItemContent
			track={track && expiredRevision === revision ? { ...track, isOnline: false } : track}
		/>
	);
}
