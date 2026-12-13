import { Router, raw } from 'express';
import { getDashboard, getRuns, getStats, receiveCallEvent } from '../controller/calls';
import { getHealth } from '../controller/health';

const routes = Router();

// Preserve the original bytes for webhook signature verification.
routes.post('/webhooks/calls', raw({ type: () => true, inflate: false }), receiveCallEvent);

routes.get('/api/stats', getStats);

routes.get('/api/dashboard', getDashboard);

routes.get('/api/runs', getRuns);

routes.get('/api/health', getHealth);

export default routes;
