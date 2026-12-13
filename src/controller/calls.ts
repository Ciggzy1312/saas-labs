import type { RequestHandler } from 'express';
import { buildDashboard, calculateStats, processCallEvent } from '../business/calls';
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
		console.error('Webhook ingestion failed', error instanceof Error ? error.name : 'UnknownError');
		res.sendStatus(503);
	}
};

export const getStats: RunHandler = (req, res) => {
	calculateStats(req.query.run_id);
	res.sendStatus(501);
};

export const getDashboard: RunHandler = (req, res) => {
	buildDashboard(req.query.run_id);
	res.sendStatus(501);
};
