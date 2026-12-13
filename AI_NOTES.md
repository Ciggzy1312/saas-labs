# AI notes

## How I used AI

I used OpenAI Codex in ChatGPT to review the assignment, draft the design, scaffold the Express routes and implement the D1 migration, webhook ingestion, read APIs and dashboard. I also used it to exercise the service with the simulator, check the UI in a browser and draft the documentation.

## Two decisions I changed

1. **When to compute stats.** Codex proposed aggregating calls and agents on every read. The dashboard polls every two seconds, often when nothing has changed. I chose a five-table design with a raw event log and precomputed `run_stats`. Writes do more work, but the stats endpoint reads one row. Keeping the wait sum and sample count lets a late queue event correct the average.
2. **How to find a run.** The first UI required typing a run ID. A supervisor would have to copy it from the simulator output. I asked for a dropdown listing every available run. It fetches IDs when opened and lets the supervisor pin a run or follow the latest one.

## What I wrote and fixed myself

I followed Cloudflare’s documentation to set up the Worker, connect D1 and deploy the service manually, without AI. I also debugged the production secret issue myself. In [`src/business/calls.ts`](src/business/calls.ts), I replaced the generated `process.env.WEBHOOK_SECRET` lookup with `env.WEBHOOK_SECRET` from `cloudflare:workers` and declared the required secret in [`wrangler.jsonc`](wrangler.jsonc).

## How I checked the result

The simulator compared the HTTP stats responses with its expected values for both packs. All ten checks passed locally from a clean checkout. Browser checks covered switching runs and keeping the selected run pinned across refreshes.
