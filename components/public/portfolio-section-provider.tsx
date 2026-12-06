'use client';

import {
	createContext,
	Suspense,
	use,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	type ReactNode,
} from 'react';
import { useQueryState } from 'nuqs';
import {
	portfolioSectionParser,
	type PortfolioSection,
} from '@/components/public/portfolio-sections';

interface SectionRequest {
	section: PortfolioSection | null;
	version: number;
}

interface PortfolioSectionState {
	section: PortfolioSection | null;
	setSection: (section: PortfolioSection | null) => void;
}

const PortfolioSectionContext = createContext<PortfolioSectionState | null>(null);

function readSectionFromLocation() {
	const value = new URLSearchParams(window.location.search).get('section');
	return value === null ? null : portfolioSectionParser.parse(value);
}

/** Only this bridge reads request search params; the visible grid stays prerenderable. */
function PortfolioSectionUrlSync({
	request,
	onUrlChange,
}: {
	request: SectionRequest | null;
	onUrlChange: (section: PortfolioSection | null) => void;
}) {
	const [section, setSection] = useQueryState('section', portfolioSectionParser);
	const handledVersion = useRef(0);

	useEffect(() => {
		const restoreSection = () => onUrlChange(readSectionFromLocation());
		window.addEventListener('popstate', restoreSection);
		return () => window.removeEventListener('popstate', restoreSection);
	}, [onUrlChange]);

	useEffect(() => {
		if (request && request.version !== handledVersion.current) {
			handledVersion.current = request.version;
			void setSection(request.section);
		} else if (section === readSectionFromLocation()) {
			// Next's query adapter can report an older transition after Back/Forward.
			// The URL bridge must relay external updates across the Suspense boundary.
			// eslint-disable-next-line react-doctor/no-pass-data-to-parent
			onUrlChange(section);
		}
	}, [request, section, setSection, onUrlChange]);

	return null;
}

export function PortfolioSectionProvider({ children }: { children: ReactNode }) {
	const [section, setSection] = useState<PortfolioSection | null>(null);
	const [request, setRequest] = useState<SectionRequest | null>(null);

	const selectSection = useCallback((nextSection: PortfolioSection | null) => {
		setSection(nextSection);
		setRequest((previous) => ({ section: nextSection, version: (previous?.version ?? 0) + 1 }));
	}, []);
	const contextValue = useMemo(
		() => ({ section, setSection: selectSection }),
		[section, selectSection],
	);

	return (
		<PortfolioSectionContext value={contextValue}>
			<Suspense fallback={null}>
				<PortfolioSectionUrlSync request={request} onUrlChange={setSection} />
			</Suspense>
			{children}
		</PortfolioSectionContext>
	);
}

export function usePortfolioSection() {
	const state = use(PortfolioSectionContext);
	if (!state) throw new Error('Portfolio section controls require PortfolioSectionProvider.');
	return state;
}
