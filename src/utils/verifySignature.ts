import { createHmac, timingSafeEqual } from 'node:crypto';
import type { WebhookDelivery } from '../types/calls';

export function verifySignature({ rawBody, signature }: WebhookDelivery, secret: string): boolean {
	if (!signature || !/^sha256=[a-fA-F0-9]{64}$/.test(signature)) return false;

	const expected = createHmac('sha256', secret).update(rawBody).digest();
	return timingSafeEqual(expected, Buffer.from(signature.slice(7), 'hex'));
}
