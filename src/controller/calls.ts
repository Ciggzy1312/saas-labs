import type { RequestHandler } from 'express';
import { buildDashboard, getRunStats, listRuns, processCallEvent } from '../business/calls';
import type { RunQuery } from '../types/calls';

type RunHandler = RequestHandler<Record<string, never>, unknown, unknown, RunQuery>;

export const receiveCallEvent: RequestHandler = async (req, res) => {
	try {
		const result = await processCallEvent({ rawBody: req.body ?? {}, signature: req.get('X-Signature') });
		if (result === 'unauthorized') {
			res.sendStatus(401);
		} else if (result === 'invalid') {
			res.sendStatus(400);
		} else {
			res.sendStatus(204);
		}
	} catch (error) {
		console.error('Webhook ingestion failed', error);
		res.sendStatus(503);
	}
};

export const getStats: RunHandler = async (req, res) => {
	res.set('Cache-Control', 'no-store');
	const runId = req.query.run_id;
	if (typeof runId !== 'string' || !runId.trim()) {
		res.status(400).json({ error: 'Provide exactly one non-empty run_id.' });
		return;
	}

	try {
		res.json(await getRunStats(runId));
	} catch (error) {
		console.error('Stats lookup failed', error);
		res.status(503).json({ error: 'Stats temporarily unavailable.' });
	}
};

export const getRuns: RequestHandler = async (_req, res) => {
	res.set('Cache-Control', 'no-store');
	try {
		res.json({ runs: await listRuns() });
	} catch (error) {
		console.error('Run list lookup failed', error);
		res.status(503).json({ error: 'Run list temporarily unavailable.' });
	}
};

export const getDashboard: RunHandler = async (req, res) => {
	res.set('Cache-Control', 'no-store');
	const runId = req.query.run_id;
	if (runId !== undefined && (typeof runId !== 'string' || !runId.trim())) {
		res.status(400).json({ error: 'Provide a single non-empty run_id or omit it for the latest run.' });
		return;
	}

	try {
		res.json(await buildDashboard(runId));
	} catch (error) {
		console.error('Dashboard lookup failed', error);
		res.status(503).json({ error: 'Dashboard temporarily unavailable.' });
	}
};
