export interface WebhookDelivery {
	rawBody: Uint8Array;
	signature: string | undefined;
}

export interface RunQuery {
	run_id?: string;
}

type AgentStatus = 'available' | 'on_call' | 'break' | 'offline';

export type CallEvent = {
	event_id: string;
	run_id: string;
	occurred_ms: number;
} & (
	| { type: 'call.queued'; call_id: string; from: string; queue: string }
	| { type: 'call.ringing' | 'call.answered'; call_id: string; agent_id: string }
	| { type: 'call.ended'; call_id: string; reason: 'completed' | 'abandoned' }
	| { type: 'agent.status_changed'; agent_id: string; name: string; status: AgentStatus }
);
