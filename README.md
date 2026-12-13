# Callboard

A live call center dashboard for supervisors. A TypeScript and Express service on Cloudflare Workers receives signed call events, updates D1 and serves the dashboard. The browser refreshes every two seconds.

[Live dashboard](https://saas-labs.deepayanmukherjee1312.workers.dev/) · [Design](DESIGN.md) · [AI notes](AI_NOTES.md) · [Assignment](ASSIGNMENT.md)

## Run locally

Use **Node.js 24**, **npm 11** and **Git 2**. The local checks ran on Node 24.22.1, npm 11.19.1 and Git 2.56.0. The lockfile supplies Wrangler. Local development uses a SQLite-backed D1 database and requires no Cloudflare account or Docker.

In a terminal with port 8787 free, run these commands in order. If you already cloned the repository, start with `npm ci` in its root.

```sh
git clone https://github.com/Ciggzy1312/saas-labs.git
cd saas-labs
npm ci --no-audit --no-fund
npx wrangler d1 migrations apply DB --local
npm run dev -- --local --port 8787 --env-file .env.example
```

If Wrangler asks to apply the local migration, answer **Y**. Keep the server running and open the [local dashboard](http://127.0.0.1:8787/). An empty queue is expected until the first delivery. The [health check](http://127.0.0.1:8787/api/health) should return `{"healthy":true}`.

### Configuration

`WEBHOOK_SECRET` is the only application environment variable. The start command loads the public test value `replace-with-a-local-test-value` from [`.env.example`](.env.example). The local simulator command below uses the same value. `DB` is the D1 binding defined in [`wrangler.jsonc`](wrangler.jsonc). Local data persists under `.wrangler/state/`.

In production, `WEBHOOK_SECRET` is a Worker secret. Keep the real value out of Git and share it privately with the reviewer.

## Run the checks

Open a second terminal **in the repository root** (the directory containing `package.json`). Leave the dashboard open to watch the runs change.

```sh
node simulator/sim.mjs --url http://127.0.0.1:8787/webhooks/calls --secret replace-with-a-local-test-value --pack all
```

The simulator sends signed webhooks and compares each run’s stats with its expected values. Both `clean` and `messy` passed in a fresh local checkout **(10 of 10 checks, default seed)**. The run picker shows nine runs after this check on an empty database. The `empty_run` check sends no events and verifies that an unknown run returns zeros.

To watch calls move through the queue more slowly, run the following command.

```sh
node simulator/sim.mjs --url http://127.0.0.1:8787/webhooks/calls --secret replace-with-a-local-test-value --check open_calls --rate 3
```

Choose a run in the dropdown to pin it, or select **Follow latest**. Wait times advance with the latest event timestamp in that run. They stop when events stop.

Run `npx tsc --noEmit` to type-check the Worker. The separate `npm test -- --run` command runs the original [Vitest starter tests](test/index.spec.ts). They still expect a Hello World response and are out of date. The simulator above exercises the implemented service.

## Local endpoints

| Method | URL | Purpose |
| --- | --- | --- |
| GET | [Dashboard](http://127.0.0.1:8787/) | Supervisor view |
| POST | `http://127.0.0.1:8787/webhooks/calls` | Receive one signed event |
| GET | [Stats for an example run](http://127.0.0.1:8787/api/stats?run_id=demo) | Metrics for a required `run_id`. Replace `demo` with a returned ID. |
| GET | [Available runs](http://127.0.0.1:8787/api/runs) | Run IDs ordered by most recent activity |
| GET | [Dashboard snapshot](http://127.0.0.1:8787/api/dashboard) | Latest run by default. Add `?run_id=demo` to pin a run. |
| GET | [Health](http://127.0.0.1:8787/api/health) | D1 connectivity |

## Check the deployment

The webhook URL is `https://saas-labs.deepayanmukherjee1312.workers.dev/webhooks/calls`. Replace `<SECRET>` with the shared secret sent separately. This command creates simulator runs on the [live dashboard](https://saas-labs.deepayanmukherjee1312.workers.dev/).

```sh
node simulator/sim.mjs --url https://saas-labs.deepayanmukherjee1312.workers.dev/webhooks/calls --secret "<SECRET>" --pack all
```

## Time spent

I finished the core logic in under two hours. Setup, deployment and debugging production issues took additional time. I don’t have an exact total for those steps, so the under-two-hour estimate applies only to the core logic.
