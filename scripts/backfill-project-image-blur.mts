import { parseArgs } from 'node:util';
import { projectImageBackfillResult } from '../lib/schemas/project-image-backfill';
import { required, verifiedOrigin } from './platform.mjs';
import { verifyPreview } from './preview-controller.mjs';

class BackfillCommandError extends Error {}

async function targetOrigin(value: string) {
	const origin = new URL(value);
	const headers = new Headers();
	if (origin.origin !== value.replace(/\/$/, '')) {
		throw new BackfillCommandError('Pass an origin without credentials, a path or a query.');
	}
	if (
		origin.origin === 'https://www.gonzalopozo.dev' ||
		(['http:', 'https:'].includes(origin.protocol) &&
			['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname))
	) {
		return { origin, headers };
	}
	if (origin.protocol !== 'https:' || !/^[a-z0-9-]+\.vercel\.app$/.test(origin.hostname)) {
		throw new BackfillCommandError(
			'Choose the canonical site, a verified Preview or loopback.',
		);
	}
	const { deployment } = await verifyPreview(origin.hostname);
	if (verifiedOrigin(deployment) !== origin.origin) {
		throw new BackfillCommandError('The origin differs from the verified Preview deployment.');
	}
	headers.set('x-vercel-protection-bypass', required('VERCEL_AUTOMATION_BYPASS_SECRET'));
	return { origin, headers };
}

async function requestBatch(url: URL, headers: Headers) {
	const response = await fetch(url, {
		method: 'POST',
		headers,
		redirect: 'error',
		cache: 'no-store',
		signal: AbortSignal.timeout(65_000),
	});
	if (!response.ok)
		throw new BackfillCommandError(`Backfill request failed with status ${response.status}.`);
	return projectImageBackfillResult.parse(await response.json());
}

async function main() {
	const { values } = parseArgs({
		options: {
			origin: { type: 'string' },
			apply: { type: 'boolean', default: false },
			regenerate: { type: 'boolean', default: false },
		},
	});
	if (!values.origin)
		throw new BackfillCommandError(
			'Usage: pnpm og-images:backfill --origin <app-origin> [--apply] [--regenerate]',
		);
	if (!process.env.CRON_SECRET)
		throw new BackfillCommandError('Load the target environment’s CRON_SECRET first.');
	const { origin, headers } = await targetOrigin(values.origin);
	headers.set('authorization', `Bearer ${process.env.CRON_SECRET}`);
	const url = new URL('/api/cron/og-images', origin);
	url.searchParams.set('mode', values.apply ? 'apply' : 'dry-run');
	url.searchParams.set('regenerate', String(values.regenerate));
	const summary = { ready: 0, updated: 0, skipped: 0, failed: 0 };
	let afterId = 0;
	console.info(`Project image backfill mode ${url.searchParams.get('mode')} on ${url.origin}`);
	for (;;) {
		url.searchParams.set('afterId', String(afterId));
		const batch = await requestBatch(url, headers);
		for (const record of batch.records) {
			summary[record.status]++;
			console.info(JSON.stringify(record));
		}
		if (batch.nextAfterId === null) break;
		if (batch.nextAfterId <= afterId)
			throw new BackfillCommandError('The cursor did not advance.');
		afterId = batch.nextAfterId;
	}
	console.info(JSON.stringify(summary));
	if (summary.failed) process.exitCode = 1;
}

await main().catch((error: unknown) => {
	console.error(
		error instanceof BackfillCommandError
			? error.message
			: 'Backfill stopped. Check the target configuration and rerun to resume.',
	);
	process.exitCode = 1;
});
