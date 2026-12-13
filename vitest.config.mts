import { randomUUID } from 'node:crypto';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [
		cloudflareTest({
			wrangler: { configPath: './wrangler.jsonc' },
			miniflare: {
				bindings: {
					WEBHOOK_SECRET: randomUUID(),
					TEST_MIGRATIONS: await readD1Migrations('./migrations'),
				},
			},
		}),
	],
});
