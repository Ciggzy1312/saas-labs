import { Router, raw } from 'express';
import { getDashboard, getStats, receiveCallEvent } from '../controller/calls';
import { getHealth } from '../controller/health';

const routes = Router();

// Preserve the original bytes for webhook signature verification.
routes.post('/webhooks/calls', raw({ type: 'application/json', inflate: false }), receiveCallEvent);

routes.get('/api/stats', getStats);

routes.get('/api/dashboard', getDashboard);

routes.get('/api/health', getHealth);

export default routes;
