-- All times are Unix milliseconds. Vendor time drives waits, receipt time orders runs.
CREATE TABLE runs (
    run_id TEXT PRIMARY KEY NOT NULL,
    first_received_ms INTEGER,
    last_received_ms INTEGER,
    latest_occurred_ms INTEGER
) STRICT;

CREATE INDEX runs_recent ON runs (last_received_ms DESC, run_id);

-- Insert only verified, validated events. Keep the original JSON text, including whitespace.
-- A duplicate primary key aborts the write. Let it roll back the entire ingestion batch.
CREATE TABLE events (
    event_id TEXT PRIMARY KEY NOT NULL,
    run_id TEXT NOT NULL REFERENCES runs(run_id) ON DELETE CASCADE,
    occurred_ms INTEGER NOT NULL,
    received_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
    raw_body TEXT NOT NULL CHECK (json_valid(raw_body)),
    event_type TEXT GENERATED ALWAYS AS (json_extract(raw_body, '$.type')) VIRTUAL NOT NULL,
    CHECK (json_extract(raw_body, '$.event_id') IS event_id),
    CHECK (json_extract(raw_body, '$.run_id') IS run_id),
    CHECK (event_type IN ('call.queued', 'call.ringing', 'call.answered', 'call.ended', 'agent.status_changed'))
) STRICT;

CREATE INDEX events_replay ON events (run_id, occurred_ms, event_id);

-- Calls can arrive in any order. An agent may answer without ever reporting status.
CREATE TABLE calls (
    run_id TEXT NOT NULL REFERENCES runs(run_id) ON DELETE CASCADE,
    call_id TEXT NOT NULL,
    queued_ms INTEGER,
    caller_number TEXT,
    queue TEXT,
    ringing_ms INTEGER,
    ringing_agent_id TEXT,
    answered_ms INTEGER,
    answering_agent_id TEXT,
    ended_ms INTEGER,
    reason TEXT CHECK (reason IN ('completed', 'abandoned')),
    wait_ms INTEGER GENERATED ALWAYS AS (answered_ms - queued_ms) VIRTUAL,
    is_answered INTEGER GENERATED ALWAYS AS (answered_ms IS NOT NULL) VIRTUAL,
    is_abandoned INTEGER GENERATED ALWAYS AS (reason IS 'abandoned' AND answered_ms IS NULL) VIRTUAL,
    is_in_progress INTEGER GENERATED ALWAYS AS (answered_ms IS NOT NULL AND ended_ms IS NULL) VIRTUAL,
    is_waiting INTEGER GENERATED ALWAYS AS (answered_ms IS NULL AND ended_ms IS NULL) VIRTUAL,
    within_sla INTEGER GENERATED ALWAYS AS (COALESCE(wait_ms <= 20000, 0)) VIRTUAL,
    PRIMARY KEY (run_id, call_id),
    CHECK ((ended_ms IS NULL) = (reason IS NULL))
) STRICT;

CREATE INDEX calls_waiting ON calls (run_id, queued_ms, call_id) WHERE is_waiting = 1;
CREATE INDEX calls_recent ON calls (run_id, ended_ms DESC, call_id) WHERE ended_ms IS NOT NULL;

CREATE TABLE agents (
    run_id TEXT NOT NULL REFERENCES runs(run_id) ON DELETE CASCADE,
    agent_id TEXT NOT NULL,
    name TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('available', 'on_call', 'break', 'offline')),
    occurred_ms INTEGER NOT NULL,
    event_id TEXT NOT NULL,
    PRIMARY KEY (run_id, agent_id)
) STRICT;

-- Preserve the exact numerator and denominator. An answer without a queue time
-- counts against SLA but does not contribute to the average.
CREATE TABLE run_stats (
    run_id TEXT PRIMARY KEY NOT NULL REFERENCES runs(run_id) ON DELETE CASCADE,
    total_calls INTEGER NOT NULL DEFAULT 0,
    answered INTEGER NOT NULL DEFAULT 0,
    abandoned INTEGER NOT NULL DEFAULT 0,
    in_progress INTEGER NOT NULL DEFAULT 0,
    waiting INTEGER NOT NULL DEFAULT 0,
    total_wait_ms INTEGER NOT NULL DEFAULT 0,
    timed_answers INTEGER NOT NULL DEFAULT 0,
    sla_answers INTEGER NOT NULL DEFAULT 0,
    avg_wait_seconds REAL GENERATED ALWAYS AS (
        COALESCE(ROUND(total_wait_ms / 1000.0 / NULLIF(timed_answers, 0), 1), 0.0)
    ) STORED,
    sla_percent REAL GENERATED ALWAYS AS (
        COALESCE(ROUND(100.0 * sla_answers / NULLIF(answered + abandoned, 0), 1), 0.0)
    ) STORED,
    agents_available INTEGER NOT NULL DEFAULT 0,
    agents_on_call INTEGER NOT NULL DEFAULT 0,
    agents_break INTEGER NOT NULL DEFAULT 0,
    agents_offline INTEGER NOT NULL DEFAULT 0
) STRICT;

CREATE TRIGGER runs_initialize_stats AFTER INSERT ON runs
BEGIN
    INSERT INTO run_stats (run_id) VALUES (NEW.run_id);
END;

-- The first accepted event creates its parent run before the statement's FK check.
CREATE TRIGGER events_update_run AFTER INSERT ON events
BEGIN
    INSERT INTO runs (run_id, first_received_ms, last_received_ms, latest_occurred_ms)
    VALUES (NEW.run_id, NEW.received_ms, NEW.received_ms, NEW.occurred_ms)
    ON CONFLICT (run_id) DO UPDATE SET
        first_received_ms = COALESCE(first_received_ms, NEW.received_ms),
        last_received_ms = NEW.received_ms,
        latest_occurred_ms = MAX(COALESCE(latest_occurred_ms, NEW.occurred_ms), NEW.occurred_ms);
END;

-- Use UPSERT, never INSERT OR REPLACE. Each row contributes once to its run.
-- Updates subtract the old contribution before adding the new one.
CREATE TRIGGER calls_keep_run BEFORE UPDATE OF run_id ON calls
WHEN OLD.run_id <> NEW.run_id
BEGIN
    SELECT RAISE(ABORT, 'Cannot move calls between runs');
END;

CREATE TRIGGER calls_stats_insert AFTER INSERT ON calls
BEGIN
    UPDATE run_stats SET
        total_calls = total_calls + 1,
        answered = answered + NEW.is_answered,
        abandoned = abandoned + NEW.is_abandoned,
        in_progress = in_progress + NEW.is_in_progress,
        waiting = waiting + NEW.is_waiting,
        total_wait_ms = total_wait_ms + COALESCE(NEW.wait_ms, 0),
        timed_answers = timed_answers + (NEW.wait_ms IS NOT NULL),
        sla_answers = sla_answers + NEW.within_sla
    WHERE run_id = NEW.run_id;
END;

CREATE TRIGGER calls_stats_update AFTER UPDATE ON calls
BEGIN
    UPDATE run_stats SET
        answered = answered - OLD.is_answered + NEW.is_answered,
        abandoned = abandoned - OLD.is_abandoned + NEW.is_abandoned,
        in_progress = in_progress - OLD.is_in_progress + NEW.is_in_progress,
        waiting = waiting - OLD.is_waiting + NEW.is_waiting,
        total_wait_ms = total_wait_ms - COALESCE(OLD.wait_ms, 0) + COALESCE(NEW.wait_ms, 0),
        timed_answers = timed_answers - (OLD.wait_ms IS NOT NULL) + (NEW.wait_ms IS NOT NULL),
        sla_answers = sla_answers - OLD.within_sla + NEW.within_sla
    WHERE run_id = NEW.run_id;
END;

CREATE TRIGGER calls_stats_delete AFTER DELETE ON calls
BEGIN
    UPDATE run_stats SET
        total_calls = total_calls - 1,
        answered = answered - OLD.is_answered,
        abandoned = abandoned - OLD.is_abandoned,
        in_progress = in_progress - OLD.is_in_progress,
        waiting = waiting - OLD.is_waiting,
        total_wait_ms = total_wait_ms - COALESCE(OLD.wait_ms, 0),
        timed_answers = timed_answers - (OLD.wait_ms IS NOT NULL),
        sla_answers = sla_answers - OLD.within_sla
    WHERE run_id = OLD.run_id;
END;

CREATE TRIGGER agents_keep_run BEFORE UPDATE OF run_id ON agents
WHEN OLD.run_id <> NEW.run_id
BEGIN
    SELECT RAISE(ABORT, 'Cannot move agents between runs');
END;

CREATE TRIGGER agents_stats_insert AFTER INSERT ON agents
BEGIN
    UPDATE run_stats SET
        agents_available = agents_available + (NEW.status = 'available'),
        agents_on_call = agents_on_call + (NEW.status = 'on_call'),
        agents_break = agents_break + (NEW.status = 'break'),
        agents_offline = agents_offline + (NEW.status = 'offline')
    WHERE run_id = NEW.run_id;
END;

CREATE TRIGGER agents_stats_update AFTER UPDATE ON agents
WHEN OLD.status <> NEW.status
BEGIN
    UPDATE run_stats SET
        agents_available = agents_available - (OLD.status = 'available') + (NEW.status = 'available'),
        agents_on_call = agents_on_call - (OLD.status = 'on_call') + (NEW.status = 'on_call'),
        agents_break = agents_break - (OLD.status = 'break') + (NEW.status = 'break'),
        agents_offline = agents_offline - (OLD.status = 'offline') + (NEW.status = 'offline')
    WHERE run_id = NEW.run_id;
END;

CREATE TRIGGER agents_stats_delete AFTER DELETE ON agents
BEGIN
    UPDATE run_stats SET
        agents_available = agents_available - (OLD.status = 'available'),
        agents_on_call = agents_on_call - (OLD.status = 'on_call'),
        agents_break = agents_break - (OLD.status = 'break'),
        agents_offline = agents_offline - (OLD.status = 'offline')
    WHERE run_id = OLD.run_id;
END;
