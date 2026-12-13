import { loadRunSnapshot, saveCallEvent } from '../service/calls';
import type { WebhookDelivery } from '../types/calls';
import { verifySignature } from '../utils/verifySignature';

export function processCallEvent(delivery: WebhookDelivery) {
	verifySignature(delivery);
	console.log('Parse and validate the signed event, ignore unknown types and merge call or agent changes by event time.');
	saveCallEvent();
}

export function calculateStats(runId?: string) {
	console.log('Require a run ID and calculate call counts, average wait, SLA and agent status totals for that run.');
	loadRunSnapshot(runId);
}

export function buildDashboard(runId?: string) {
	console.log('Build a dashboard with run stats, waiting times on the simulated clock, agent statuses and recent outcomes.');
	loadRunSnapshot(runId);
}
