import { loadRunSnapshot, saveCallEvent } from '../service/calls';
import type { WebhookDelivery } from '../types/calls';
import { verifySignature } from '../utils/verifySignature';
import { parseEvent } from './parseEvent';

export async function processCallEvent(delivery: WebhookDelivery) {
	const secret = process.env.WEBHOOK_SECRET;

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

export function calculateStats(runId?: string) {
	console.log('Require a run ID and calculate call counts, average wait, SLA and agent status totals for that run.');
	loadRunSnapshot(runId);
}

export function buildDashboard(runId?: string) {
	console.log('Build a dashboard with run stats, waiting times on the simulated clock, agent statuses and recent outcomes.');
	loadRunSnapshot(runId);
}
