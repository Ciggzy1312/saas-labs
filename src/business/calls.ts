import { env } from 'cloudflare:workers';
import { loadRunIds, loadRunSnapshot, loadRunStats, saveCallEvent } from '../service/calls';
import type { DashboardSnapshot, RunStats, RunStatsRow, WebhookDelivery } from '../types/calls';
import { verifySignature } from '../utils/verifySignature';
import { parseEvent } from './parseEvent';

export async function processCallEvent(delivery: WebhookDelivery) {
	const secret = env.WEBHOOK_SECRET;

	if (!secret) throw new Error('WEBHOOK_SECRET is not configured');
	
	if (!verifySignature(delivery, secret)) return 'unauthorized';

	let raw: string;
	try {
		raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(delivery.rawBody);
	} catch {
		return 'invalid';
	}

	const event = parseEvent(raw);
	if (event === 'invalid' || event === 'ignored') return event;

	await saveCallEvent(event, raw);
	return 'accepted';
}

export async function getRunStats(runId: string): Promise<RunStats> {
	return formatStats(await loadRunStats(runId));
}

function formatStats(row: RunStatsRow | null): RunStats {
	return {
		total_calls: row?.total_calls ?? 0,
		answered: row?.answered ?? 0,
		abandoned: row?.abandoned ?? 0,
		in_progress: row?.in_progress ?? 0,
		waiting: row?.waiting ?? 0,
		avg_wait_seconds: row?.avg_wait_seconds ?? 0,
		sla_percent: row?.sla_percent ?? 0,
		agents: {
			available: row?.agents_available ?? 0,
			on_call: row?.agents_on_call ?? 0,
			break: row?.agents_break ?? 0,
			offline: row?.agents_offline ?? 0,
		},
	};
}

export async function listRuns(): Promise<string[]> {
	const rows = await loadRunIds();
	return rows.map(row => row.run_id);
}

export async function buildDashboard(runId?: string): Promise<DashboardSnapshot> {
	const { summary, waiting, agents, recent } = await loadRunSnapshot(runId);
	const now = summary?.latest_occurred_ms ?? null;

	return {
		run_id: summary?.run_id ?? runId ?? null,
		now_ms: now,
		stats: formatStats(summary ?? null),
		waiting_calls: waiting.map((call) => ({
			...call,
			wait_seconds: now === null || call.queued_ms === null ? null : (now - call.queued_ms) / 1000,
		})),
		agents,
		recent_calls: recent,
	};
}
