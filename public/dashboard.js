'use strict';

const byId = id => document.getElementById(id);
const states = { available: 'Available', on_call: 'On call', break: 'Break', offline: 'Offline' };
const clock = ms => ms == null ? '—' : new Date(ms).toISOString().slice(11, 19);
const duration = seconds => {
	if (seconds == null) return '—';
	const time = Math.max(0, Math.floor(seconds));
	return String(Math.floor(time / 60)).padStart(2, '0') + ':' + String(time % 60).padStart(2, '0');
};

let snapshot;
let agentFilter = '';
let paused = false;
let pending;
let pinned = new URLSearchParams(location.search).get('run_id') || '';

function element(tag, text, className) {
	const node = document.createElement(tag);
	if (text != null) node.textContent = text;
	if (className) node.className = className;
	return node;
}

function badge(status) {
	return element('span', states[status] || status[0].toUpperCase() + status.slice(1), 'pill ' + status);
}

function callRow(call, ...values) {
	const row = element('tr');
	const caller = element('td', call.caller || call.call_id);
	caller.title = call.call_id;
	const icon = document.querySelector('.metrics svg').cloneNode(true);
	icon.setAttribute('class', 'caller-icon');
	caller.prepend(icon);
	row.append(caller);
	for (const value of [call.queue, ...values]) {
		const cell = element('td');
		if (value instanceof Node) cell.append(value);
		else cell.textContent = value ?? '—';
		row.append(cell);
	}
	return row;
}

function renderQueue() {
	const calls = [...snapshot.waiting_calls];
	if (byId('order').value === 'short') {
		calls.sort((a, b) => (a.wait_seconds ?? Infinity) - (b.wait_seconds ?? Infinity));
	}
	byId('queue').replaceChildren(...calls.map(call => {
		const state = badge(call.ringing_agent_id ? 'ringing' : 'waiting');
		const row = callRow(call, state, duration(call.wait_seconds));
		if (call.wait_seconds > 20) {
			row.lastChild.className = 'over';
			row.lastChild.title = 'Over 20 seconds';
		}
		return row;
	}));
	byId('no-calls').hidden = calls.length !== 0;
}

function renderAgents() {
	const agents = snapshot.agents.filter(agent => !agentFilter || agent.status === agentFilter);
	byId('clear-filter').hidden = !agentFilter;
	for (const [status, count] of Object.entries(snapshot.stats.agents)) {
		const button = byId('filter-' + status);
		button.setAttribute('aria-pressed', String(status === agentFilter));
		button.lastChild.textContent = count;
	}
	byId('agents').replaceChildren(...agents.map(agent => {
		const initials = agent.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
		const item = element('li');
		const label = element('span', agent.name, 'name');
		label.title = agent.agent_id;
		const status = badge(agent.status);
		status.title = 'Since ' + clock(agent.status_changed_ms) + ' UTC';
		item.append(element('span', initials, 'avatar'), label, status);
		return item;
	}));
	const empty = byId('no-agents');
	empty.hidden = agents.length > 0;
	empty.firstElementChild.nextElementSibling.textContent = agentFilter ? 'No agents with this status' : 'No agents yet';
	empty.lastElementChild.hidden = Boolean(agentFilter);
}

function renderRecent() {
	const filter = byId('outcome').value;
	const agents = new Map(snapshot.agents.map(agent => [agent.agent_id, agent.name]));
	const calls = snapshot.recent_calls.filter(call => !filter || call.outcome === filter);
	byId('recent').replaceChildren(...calls.map(call => {
		const endOfWait = call.answered_ms ?? (call.outcome === 'abandoned' ? call.ended_ms : null);
		const wait = call.queued_ms == null || endOfWait == null ? null : (endOfWait - call.queued_ms) / 1000;
		const talk = call.answered_ms == null ? null : (call.ended_ms - call.answered_ms) / 1000;
		return callRow(call, agents.get(call.agent_id) ?? call.agent_id, duration(wait), duration(talk), clock(call.ended_ms), badge(call.outcome));
	}));
	byId('no-recent').hidden = calls.length !== 0;
	byId('no-recent').firstElementChild.textContent = filter ? 'No matching recent calls' : 'No calls have ended yet';
}

function render(data) {
	if (snapshot?.run_id !== data.run_id) {
		agentFilter = '';
		byId('outcome').value = '';
		document.querySelectorAll('.scroll').forEach(panel => panel.scrollTop = 0);
	}
	snapshot = data;
	const stats = data.stats;
	byId('run').textContent = data.run_id || 'Latest run';
	byId('choose').title = (pinned ? 'Pinned run' : 'Following latest run') + (data.run_id ? ' · ' + data.run_id : '');
	byId('clock').textContent = data.now_ms == null ? '--:--:-- UTC' : clock(data.now_ms) + ' UTC';
	for (const key of ['total_calls', 'answered', 'in_progress', 'abandoned', 'waiting']) {
		byId(key).textContent = stats[key].toLocaleString();
	}
	byId('avg_wait_seconds').textContent = stats.avg_wait_seconds.toFixed(1) + 's';
	byId('sla_percent').textContent = stats.sla_percent.toFixed(1) + '%';
	byId('gauge').style.setProperty('--level', stats.sla_percent + '%');
	byId('agent-count').textContent = data.agents.length;
	const segments = Object.keys(states).filter(key => stats.agents[key]).map(key => {
		const bar = element('i', null, key);
		bar.style.flex = stats.agents[key];
		return bar;
	});
	document.querySelector('.distribution').replaceChildren(...segments);
	renderQueue();
	renderAgents();
	renderRecent();
}

function connection(label, style, notice = '') {
	const status = byId('status');
	if (status.textContent !== label) status.textContent = label;
	status.className = style;
	byId('notice').hidden = !notice;
	if (byId('notice').textContent !== notice) byId('notice').textContent = notice;
}

// Skip overlapping ticks. A stalled request must not block future snapshots indefinitely.
async function poll() {
	if (paused || pending) return;
	const request = new AbortController();
	pending = request;
	const timeout = setTimeout(() => request.abort(), 8000);
	try {
		const url = new URL('/api/dashboard', location.origin);
		if (pinned) url.searchParams.set('run_id', pinned);
		const response = await fetch(url, { cache: 'no-store', signal: request.signal });
		if (!response.ok) throw new Error('Dashboard unavailable');
		const data = await response.json();
		if (request !== pending) return;
		if (JSON.stringify(data) !== JSON.stringify(snapshot)) render(data);
		connection('Live', 'live', pinned && data.now_ms == null ? 'No events yet for this run.' : '');
	} catch {
		if (request !== pending) return;
		connection('Retrying', 'stale', snapshot
			? 'Connection interrupted. Showing the last successful update while reconnecting.'
			: 'Unable to load the dashboard. Retrying every 2 seconds.');
	} finally {
		clearTimeout(timeout);
		if (request === pending) pending = null;
	}
}

function stopRequest() {
	pending?.abort();
	pending = null;
}

byId('toggle').onclick = () => {
	paused = !paused;
	const toggle = byId('toggle');
	toggle.title = paused ? 'Resume updates' : 'Pause updates';
	toggle.setAttribute('aria-label', toggle.title);
	toggle.querySelector('path').setAttribute('d', paused ? 'M7 4l12 8-12 8z' : 'M8 6v12M16 6v12');
	document.querySelector('.cadence').hidden = paused;
	if (paused) {
		stopRequest();
		connection('Paused', '');
	} else {
		connection('Connecting', '');
		poll();
	}
};

for (const [key, name] of Object.entries(states)) {
	const button = element('button', name, key);
	button.id = 'filter-' + key;
	button.append(element('b', '0'));
	button.onclick = () => {
		if (!snapshot) return;
		agentFilter = agentFilter === key ? '' : key;
		renderAgents();
	};
	document.querySelector('.filters').append(button);
}
byId('clear-filter').onclick = () => { agentFilter = ''; renderAgents(); };
byId('order').onchange = () => { if (snapshot) renderQueue(); };
byId('outcome').onchange = () => { if (snapshot) renderRecent(); };

const picker = document.querySelector('.run-picker');
const choose = byId('choose');
const menu = byId('run-menu');
const runList = byId('run-list');
const runMessage = byId('run-message');

function runUrl(id) {
	const url = new URL(location.href);
	if (id) url.searchParams.set('run_id', id);
	else url.searchParams.delete('run_id');
	return url.href;
}

byId('latest').href = runUrl('');
if (!pinned) byId('latest').setAttribute('aria-current', 'page');

// Fetch history on demand so dashboard polling stays independent of the number of runs.
async function refreshRuns() {
	if (runList.hasAttribute('aria-busy')) return;
	runList.setAttribute('aria-busy', 'true');
	runMessage.textContent = 'Loading runs…';
	try {
		const response = await fetch('/api/runs', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
		if (!response.ok) throw new Error('Runs unavailable');
		const { runs } = await response.json();
		const links = document.createDocumentFragment();
		for (const id of runs) {
			const link = element('a', id);
			link.href = runUrl(id);
			if (id === pinned) link.setAttribute('aria-current', 'page');
			links.append(link);
		}
		runList.replaceChildren(links);
		runList.scrollTop = 0;
		runMessage.textContent = runs.length ? '' : 'No runs yet.';
	} catch {
		runMessage.textContent = 'Could not refresh runs. Reopen to retry.';
	} finally {
		runList.removeAttribute('aria-busy');
	}
}

function setMenuOpen(open) {
	menu.hidden = !open;
	choose.setAttribute('aria-expanded', String(open));
	if (open) refreshRuns();
}

choose.onclick = () => setMenuOpen(menu.hidden);
function closeOutside(event) {
	if (!menu.hidden && !picker.contains(event.target)) setMenuOpen(false);
}
document.addEventListener('click', closeOutside);
document.addEventListener('focusin', closeOutside);
picker.addEventListener('keydown', event => {
	if (event.key === 'Escape' && !menu.hidden) {
		setMenuOpen(false);
		choose.focus();
	}
});

window.addEventListener('online', poll);
poll();
setInterval(poll, 2000);
