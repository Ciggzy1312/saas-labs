import { env } from 'cloudflare:workers';
import type { CallEvent } from '../types/calls';

// Each upsert owns only its lifecycle fields. Late events can fill gaps without reopening a call.
function stateChange(event: CallEvent): D1PreparedStatement {
	const { run_id, occurred_ms } = event;
	switch (event.type) {
		case 'call.queued':
			return env.DB.prepare(`
				INSERT INTO calls (run_id, call_id, queued_ms, caller_number, queue) VALUES (?, ?, ?, ?, ?)
				ON CONFLICT (run_id, call_id) DO UPDATE SET
					queued_ms = excluded.queued_ms, caller_number = excluded.caller_number, queue = excluded.queue
				WHERE calls.queued_ms IS NULL OR excluded.queued_ms < calls.queued_ms
			`).bind(run_id, event.call_id, occurred_ms, event.from, event.queue);
		case 'call.ringing':
			return env.DB.prepare(`
				INSERT INTO calls (run_id, call_id, ringing_ms, ringing_agent_id) VALUES (?, ?, ?, ?)
				ON CONFLICT (run_id, call_id) DO UPDATE SET
					ringing_ms = excluded.ringing_ms, ringing_agent_id = excluded.ringing_agent_id
				WHERE calls.ringing_ms IS NULL OR excluded.ringing_ms > calls.ringing_ms
			`).bind(run_id, event.call_id, occurred_ms, event.agent_id);
		case 'call.answered':
			return env.DB.prepare(`
				INSERT INTO calls (run_id, call_id, answered_ms, answering_agent_id) VALUES (?, ?, ?, ?)
				ON CONFLICT (run_id, call_id) DO UPDATE SET
					answered_ms = excluded.answered_ms, answering_agent_id = excluded.answering_agent_id
				WHERE calls.answered_ms IS NULL OR excluded.answered_ms < calls.answered_ms
			`).bind(run_id, event.call_id, occurred_ms, event.agent_id);
		case 'call.ended':
			return env.DB.prepare(`
				INSERT INTO calls (run_id, call_id, ended_ms, reason) VALUES (?, ?, ?, ?)
				ON CONFLICT (run_id, call_id) DO UPDATE SET ended_ms = excluded.ended_ms, reason = excluded.reason
				WHERE calls.ended_ms IS NULL OR excluded.ended_ms > calls.ended_ms
			`).bind(run_id, event.call_id, occurred_ms, event.reason);
		case 'agent.status_changed':
			return env.DB.prepare(`
				INSERT INTO agents (run_id, agent_id, name, status, occurred_ms, event_id) VALUES (?, ?, ?, ?, ?, ?)
				ON CONFLICT (run_id, agent_id) DO UPDATE SET
					name = excluded.name, status = excluded.status, occurred_ms = excluded.occurred_ms, event_id = excluded.event_id
				WHERE (excluded.occurred_ms, excluded.event_id) > (agents.occurred_ms, agents.event_id)
			`).bind(run_id, event.agent_id, event.name, event.status, occurred_ms, event.event_id);
	}
}

export async function saveCallEvent(event: CallEvent, raw: string) {
	const insertEvent = env.DB.prepare(`
		INSERT INTO events (event_id, run_id, occurred_ms, raw_body) VALUES (?, ?, ?, ?)
	`).bind(event.event_id, event.run_id, event.occurred_ms, raw);

	try {
		// The first insert creates the run via trigger. Both statements and the stats updates commit together.
		await env.DB.batch([insertEvent, stateChange(event)]);
	} catch (error) {
		// A duplicate rolls back the entire batch. Other failures must reach the sender as retryable errors.
		if (error instanceof Error && error.message.includes('UNIQUE constraint failed: events.event_id')) return;
		throw error;
	}
}

export function loadRunSnapshot(_runId?: string) {
	console.log('Read the run clock, calls and agents from D1, defaulting to the latest run for an unpinned dashboard.');
}
