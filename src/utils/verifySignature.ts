import type { WebhookDelivery } from '../types/calls';

export function verifySignature(_delivery: WebhookDelivery) {
	console.log('Verify X-Signature against the raw request body using HMAC-SHA256 and the webhook secret.');
}
