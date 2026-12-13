import type { RequestHandler } from 'express';
import { buildDashboard, calculateStats, processCallEvent } from '../business/calls';
import type { RunQuery } from '../types/calls';

type RunHandler = RequestHandler<Record<string, never>, unknown, unknown, RunQuery>;

export const receiveCallEvent: RequestHandler = (req, res) => {
	processCallEvent({ rawBody: req.body, signature: req.get('X-Signature') });
	res.sendStatus(501);
};

export const getStats: RunHandler = (req, res) => {
	calculateStats(req.query.run_id);
	res.sendStatus(501);
};

export const getDashboard: RunHandler = (req, res) => {
	buildDashboard(req.query.run_id);
	res.sendStatus(501);
};
