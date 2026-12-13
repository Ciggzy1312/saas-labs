import type { CallEvent } from '../types/calls';

function isObject(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isText(value: unknown): value is string {
	return typeof value === 'string' && value.trim().length > 0;
}

export function parseEvent(raw: string): CallEvent | 'invalid' | 'ignored' {
	let value: unknown;
	try {
		value = JSON.parse(raw);
	} catch {
		return 'invalid';
	}
	if (!isObject(value)) return 'invalid';

	const { event_id, run_id, occurred_at, type, call_id, agent_id, data } = value;
	if (!isText(event_id) || !isText(run_id) || !isText(occurred_at) || !isText(type)) return 'invalid';

	const occurred_ms = Date.parse(occurred_at);
	if (!Number.isFinite(occurred_ms)) return 'invalid';
	const base = { event_id, run_id, occurred_ms };

	switch (type) {
		case 'call.queued':
			if (!isText(call_id) || !isObject(data) || !isText(data.from) || !isText(data.queue)) return 'invalid';
			return { ...base, type, call_id, from: data.from, queue: data.queue };
		case 'call.ringing':
		case 'call.answered':
			if (!isText(call_id) || !isText(agent_id)) return 'invalid';
			return { ...base, type, call_id, agent_id };
		case 'call.ended':
			if (!isText(call_id) || !isObject(data) || (data.reason !== 'completed' && data.reason !== 'abandoned')) return 'invalid';
			return { ...base, type, call_id, reason: data.reason };
		case 'agent.status_changed': {
			if (!isText(agent_id) || !isObject(data) || !isText(data.name)) return 'invalid';
			const { name, status } = data;
			if (status !== 'available' && status !== 'on_call' && status !== 'break' && status !== 'offline') return 'invalid';
			return { ...base, type, agent_id, name, status };
		}
		default:
			return 'ignored';
	}
}
