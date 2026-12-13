import { env } from 'cloudflare:workers';

export async function isDatabaseHealthy() {
	const result = await env.DB.prepare('SELECT 1 AS ok').first<number>('ok');
	return result === 1;
}
