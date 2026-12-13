# Callboard design

Callboard shows who is waiting and how well the team is answering calls. The service pays the cost of updating metrics when events arrive so each browser can read them cheaply every two seconds.

## Components and data flow

```mermaid
flowchart LR
    V[Vendor simulator] -->|Signed POST| W[Express on Cloudflare Workers]
    W -->|One atomic batch| D[(D1)]
    V -->|GET /api/stats| W
    B[Supervisor browser] -->|GET /api/dashboard every 2s| W
    B -->|GET /api/runs on open| W
    W -->|Snapshot or stats query| D
    A[Worker static assets] -->|HTML, CSS, JS| B
```

[Routes](src/routes/index.ts) preserve the request bytes. The [controller](src/controller/calls.ts) handles HTTP and the [business layer](src/business/calls.ts) verifies `X-Signature` using HMAC-SHA256 and a timing-safe comparison before decoding JSON. Invalid signatures get `401`. Invalid JSON, missing fields, bad timestamps or invalid enum values get `400`. A valid envelope with an unknown type gets `204`. None of these paths writes to D1.

The [service](src/service/calls.ts) inserts the event and upserts the affected call or agent in one [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch). Triggers update the run and counters in that transaction. A new event gets `204` after commit. A duplicate event ID aborts the batch and also gets `204`, so a retry after a lost response has no effect. Other write failures get `503` for retry.

## Data model and ordering

The [migration](migrations/0001_call_center.sql) defines five tables.

| Table | Key | Responsibility |
| --- | --- | --- |
| `events` | `event_id` | Store the original JSON, vendor timestamp and receipt time. Event IDs are globally unique. |
| `runs` | `run_id` | Track first and last receipt and the maximum vendor timestamp across all event types. |
| `calls` | `run_id, call_id` | Keep queue, ringing, answer and end times independently, plus caller, queue, agents and outcome. |
| `agents` | `run_id, agent_id` | Keep the explicit status and name with the greatest `(occurred_ms, event_id)`. Calls alone never create agents. |
| `run_stats` | `run_id` | Store call and agent counts, total wait, timed answers, SLA hits and computed metrics. |

**A call can arrive end first.** For example, an end at 10:01 creates a terminal row. An answer at 10:00:20 received later increments answered without reopening the call. A queue event at 10:00 then supplies a 20-second wait and an SLA hit. Each update subtracts the old row’s contribution and adds the new one. The earliest queue and answer and latest ring and end win. Ringing is optional.

An unended call is waiting until answered, then in progress. An abandoned end counts only without an answer. Average wait uses answered calls with both timestamps. SLA is 100 times the number answered within 20,000 ms, divided by answered plus abandoned. An answer missing its queue remains in the SLA denominator. Both metrics round once to one decimal and return zero for empty denominators.

## Reads and trade-offs

1. **Precomputed metrics.** Stats need one indexed lookup. The dashboard reads those metrics, the run clock, waiting calls, agents and the 20 most recent outcomes in one batch. This keeps counts and lists consistent, at the cost of extra writes and more complex corrections.
2. **Two-second polling.** A full snapshot makes recovery simple. The browser keeps the last good view and retries after a failure. Polls can miss short transitions and consume reads while idle. Live wait uses the run clock minus queue time. Missing times display as unknown.
3. **Raw history.** Stored events support auditing and rebuilding state. They also retain phone numbers. The dashboard masks them, but the public demo should receive synthetic data only.
