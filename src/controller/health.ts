import type { RequestHandler } from 'express';
import { isDatabaseHealthy } from '../service/health';

export const getHealth: RequestHandler = async (_req, res) => {
	let healthy = false;
	try {
		healthy = await isDatabaseHealthy();
	} catch (error) {
		console.error('D1 health check failed', error);
	}
	res.status(healthy ? 200 : 500).json({ healthy });
};
