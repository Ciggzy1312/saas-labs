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

interface CallMetrics {
	total_calls: number;
	answered: number;
	abandoned: number;
	in_progress: number;
	waiting: number;
	avg_wait_seconds: number;
	sla_percent: number;
}

export interface RunStats extends CallMetrics {
	agents: Record<AgentStatus, number>;
}

export interface RunStatsRow extends CallMetrics {
	agents_available: number;
	agents_on_call: number;
	agents_break: number;
	agents_offline: number;
}

export interface RunSummaryRow extends RunStatsRow {
	run_id: string;
	latest_occurred_ms: number | null;
}

interface DashboardCall {
	call_id: string;
	caller: string | null;
	queue: string | null;
	queued_ms: number | null;
}

export interface WaitingCallRow extends DashboardCall {
	ringing_agent_id: string | null;
}

export interface RecentCall extends DashboardCall {
	agent_id: string | null;
	answered_ms: number | null;
	ended_ms: number;
	outcome: 'completed' | 'abandoned';
}

export interface DashboardAgent {
	agent_id: string;
	name: string;
	status: AgentStatus;
	status_changed_ms: number;
}

export interface DashboardSnapshot {
	run_id: string | null;
	now_ms: number | null;
	stats: RunStats;
	waiting_calls: (WaitingCallRow & { wait_seconds: number | null })[];
	agents: DashboardAgent[];
	recent_calls: RecentCall[];
}
