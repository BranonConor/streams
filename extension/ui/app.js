// Streams panel renderer. Read-only: renders persisted state in stable order
// and patches cards in place so nothing jumps while the user is reading.

const STATUS_LABELS = {
    pending: "Pending",
    in_progress: "In progress",
    needs_input: "Needs input",
    blocked: "Blocked",
    completed: "Completed",
};

const $ = (id) => document.getElementById(id);
const cards = new Map(); // topic id → { element, signature, status }
let lastState;

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
const absolute = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function ago(iso) {
    const seconds = Math.round((Date.parse(iso) - Date.now()) / 1000);
    const steps = [
        [60, "second"],
        [60, "minute"],
        [24, "hour"],
        [7, "day"],
        [Number.POSITIVE_INFINITY, "week"],
    ];
    let value = seconds;
    for (const [size, unit] of steps) {
        if (Math.abs(value) < size) {
            return unit === "second" && Math.abs(value) < 45 ? "just now" : relative.format(Math.round(value), unit);
        }
        value /= size;
    }
    return absolute.format(new Date(iso));
}

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function buildCard(topic) {
    const item = el("li", "topic");
    item.dataset.id = topic.id;

    const article = el("article");
    article.setAttribute("aria-labelledby", `title-${topic.id}`);

    const head = el("div", "topic__head");
    const title = el("h2", "topic__title", topic.title);
    title.id = `title-${topic.id}`;
    const status = el("span", `status status--${topic.status}`, STATUS_LABELS[topic.status] ?? topic.status);
    head.append(title, status);

    const summary = el("p", "topic__summary", topic.summary);

    const meta = el("p", "topic__meta");
    const time = el("time", "topic__time", `Updated ${ago(topic.updatedAt)}`);
    time.dateTime = topic.updatedAt;
    time.title = absolute.format(new Date(topic.updatedAt));
    meta.append(time);
    if (topic.sessionIds?.length) {
        const sessions = el("span", "topic__sessions");
        sessions.append(`${topic.sessionIds.length === 1 ? "Session" : "Sessions"} `);
        topic.sessionIds.forEach((id, i) => {
            if (i) sessions.append(", ");
            sessions.append(el("code", "", id.length > 12 ? `${id.slice(0, 8)}…` : id));
        });
        sessions.title = topic.sessionIds.join("\n");
        meta.append(sessions);
    }

    article.append(head, summary, meta);

    // Newest first: the card shows where the stream is now; history is secondary.
    if (topic.log?.length) {
        const history = el("details", "topic__history");
        const label = el("summary", "", `History (${topic.log.length})`);
        const entries = el("ol", "topic__log");
        entries.setAttribute("role", "list");
        for (const entry of [...topic.log].reverse()) {
            const row = el("li");
            const when = el("time", "topic__log-time", absolute.format(new Date(entry.at)));
            when.dateTime = entry.at;
            const state = el("span", `topic__log-status`, STATUS_LABELS[entry.status] ?? entry.status);
            row.append(when, " · ", state);
            if (entry.note) row.append(" · ", el("span", "topic__log-note", entry.note));
            entries.append(row);
        }
        history.append(label, entries);
        article.append(history);
    }

    item.append(article);
    return item;
}

const signatureOf = (topic) =>
    JSON.stringify([topic.title, topic.summary, topic.status, topic.sessionIds, topic.updatedAt, topic.archived, topic.log]);

// Append new topics at the end and swap changed cards in place. Existing
// cards never move, so a late update can't shuffle what the user is reading.
function renderList(list, topics, animate, statusChanges) {
    const seen = new Set();
    for (const topic of topics) {
        seen.add(topic.id);
        const signature = signatureOf(topic);
        const known = cards.get(topic.id);
        if (known && known.signature === signature && known.element.parentElement === list) continue;
        const card = buildCard(topic);
        // Keep an expanded history expanded when the card is rebuilt.
        if (known?.element.querySelector(".topic__history")?.open) {
            const history = card.querySelector(".topic__history");
            if (history) history.open = true;
        }
        if (animate && known) card.classList.add("topic--changed");
        if (animate && known && known.status !== topic.status) {
            statusChanges.push(`${topic.title}: ${STATUS_LABELS[topic.status] ?? topic.status}`);
        }
        if (known && known.element.parentElement === list) known.element.replaceWith(card);
        else {
            known?.element.remove();
            list.append(card);
        }
        cards.set(topic.id, { element: card, signature, status: topic.status });
    }
    return seen;
}

function render(payload, { animate = true } = {}) {
    $("sample-banner").hidden = !payload.sample;
    const error = $("error");
    if (!payload.ok) {
        error.textContent = `Streams couldn't read this session's topics (${payload.error.code}). Showing nothing rather than stale data.`;
        return;
    }
    error.textContent = "";
    lastState = payload.state;

    const active = payload.state.topics.filter((t) => !t.archived);
    const archived = payload.state.topics.filter((t) => t.archived);

    const statusChanges = [];
    const seen = new Set([
        ...renderList($("topics"), active, animate, statusChanges),
        ...renderList($("archived-topics"), archived, animate, statusChanges),
    ]);
    if (statusChanges.length) $("announcer").textContent = statusChanges.join(". ");
    for (const [id, card] of cards) {
        if (!seen.has(id)) {
            card.element.remove();
            cards.delete(id);
        }
    }

    $("empty").hidden = active.length > 0;
    $("count").textContent = active.length ? `${active.length} ${active.length === 1 ? "topic" : "topics"}` : "";
    $("archived").hidden = archived.length === 0;
    $("archived-label").textContent = `Archived (${archived.length})`;
    renderFreshness();
}

function renderFreshness() {
    if (!lastState) return;
    const times = lastState.topics.map((t) => t.updatedAt).sort();
    const latest = times.at(-1);
    $("freshness").textContent = latest
        ? `Last change ${ago(latest)}. Updated when the orchestrator processes new information.`
        : "Updated when the orchestrator processes new information.";
    for (const time of document.querySelectorAll(".topic__time")) {
        time.textContent = `Updated ${ago(time.dateTime)}`;
    }
}

function connect() {
    const status = $("connection");
    const source = new EventSource("/events");
    let first = true;
    source.onmessage = (event) => {
        status.textContent = "";
        render(JSON.parse(event.data), { animate: !first });
        first = false;
    };
    source.onerror = () => {
        status.textContent = "Reconnecting. Showing the last saved state, which may be out of date.";
    };
}

connect();
setInterval(renderFreshness, 30_000);
