// Streams panel renderer. Renders persisted state in stable order and patches
// cards in place so nothing jumps while the person is reading. The person's
// own actions (approve, rename, archive, delete) go to this panel's server.

import { CURRENT_STATES, startCurrents } from "/currents.js";

const STATUS_LABELS = {
    pending: "Pending",
    in_progress: "In progress",
    needs_input: "Needs input",
    blocked: "Blocked",
    completed: "Completed",
};

// Small line icons that sit beside, never replace, the status text.
const ICON_PATHS = {
    pending: '<circle cx="6" cy="6" r="4.25" stroke-dasharray="2.2 1.9"/>',
    in_progress: '<circle cx="6" cy="6" r="4.25"/><path d="M6 1.75a4.25 4.25 0 0 1 0 8.5z" fill="currentColor" stroke="none"/>',
    needs_input: '<circle cx="6" cy="6" r="4.25"/><path d="M6 3.6v2.9"/><circle cx="6" cy="8.35" r=".55" fill="currentColor" stroke="none"/>',
    blocked: '<circle cx="6" cy="6" r="4.25"/><path d="M3.2 8.8l5.6-5.6"/>',
    completed: '<circle cx="6" cy="6" r="4.25"/><path d="M4 6.2l1.4 1.4 2.7-2.8"/>',
    // The brand's converging currents, for streams that don't exist yet.
    proposed: '<path d="M1.5 3c3.5 0 3.5 3 9 3M1.5 6h9M1.5 9c3.5 0 3.5-3 9-3"/>',
};

const $ = (id) => document.getElementById(id);
const token = document.querySelector('meta[name="streams-token"]').content;
const cards = new Map(); // topic id → { element, signature, status }
let lastPayload;
let readOnly = true;
let currents;
let preferences = { theme: document.documentElement.dataset.themePref ?? "system", currents: true };

const relative = {
    long: new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }),
    short: new Intl.RelativeTimeFormat(undefined, { numeric: "auto", style: "short" }),
};
const absolute = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function ago(iso, style = "long") {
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
            return unit === "second" && Math.abs(value) < 45 ? "just now" : relative[style].format(Math.round(value), unit);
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

// Card text may contain [words](https://...) links. Build them as real nodes
// with textContent, never as HTML, and only for http(s) addresses.
const LINK_PATTERN = /\[([^\[\]\n]{1,80})\]\((https?:\/\/[^\s()]{1,2000})\)/g;

function richText(text) {
    const fragment = document.createDocumentFragment();
    let last = 0;
    for (const match of text.matchAll(LINK_PATTERN)) {
        let href = null;
        try {
            const url = new URL(match[2]);
            if (url.protocol === "https:" || url.protocol === "http:") href = url.href;
        } catch {}
        if (!href) continue;
        fragment.append(text.slice(last, match.index));
        const link = el("a", "topic__link", match[1]);
        link.href = href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.title = href;
        fragment.append(link);
        last = match.index + match[0].length;
    }
    fragment.append(text.slice(last));
    return fragment;
}

// The sandboxed frame may not be allowed to open windows, so ask the
// extension to open the link in the default browser. Fall back to the frame.
document.addEventListener("click", async (event) => {
    const link = event.target.closest?.("a.topic__link");
    if (!link || event.defaultPrevented) return;
    event.preventDefault();
    try {
        await post("/actions", { action: "open_link", url: link.href });
    } catch {
        window.open(link.href, "_blank", "noopener");
    }
});

function icon(name) {
    const span = el("span", "status__icon");
    span.setAttribute("aria-hidden", "true");
    span.innerHTML =
        `<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" ` +
        `stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[name]}</svg>`;
    return span;
}

// The dot says at a glance whether a stream is alive: it glows while work is
// moving or waiting on you, and settles to a still color otherwise.
function dotState(topic) {
    if (topic.archived) return "archived";
    if (topic.proposed) return "proposed";
    return topic.status;
}

function statusChip(topic) {
    const key = topic.proposed ? "proposed" : topic.status;
    const chip = el("span", `status status--${key}`);
    chip.append(icon(key), el("span", "", topic.proposed ? "Proposed" : (STATUS_LABELS[topic.status] ?? topic.status)));
    return chip;
}

// ---------------------------------------------------------------------------
// Talking to the panel server

async function post(path, body) {
    const response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Streams-Token": token },
        body: JSON.stringify(body),
    });
    const result = await response.json().catch(() => ({ ok: false, error: { message: "No response." } }));
    if (!result.ok) {
        throw Object.assign(new Error(result.error?.message ?? "Request failed."), { code: result.error?.code });
    }
    return result;
}

async function act(action, input, description) {
    focusAfterRender = input.id;
    try {
        await post("/actions", { action, ...input });
        $("announcer").textContent = description;
        $("error").textContent = "";
    } catch (error) {
        $("error").textContent = `Couldn't ${action} the stream: ${error.message}`;
    }
}

// History is newest first and paged: the first page renders up front, and
// older pages load as the reader scrolls near the end (or presses the button).
const HISTORY_PAGE = 20;
const historyShown = new Map(); // topic id -> entries shown, kept across re-renders

function logRow(entry) {
    const row = el("li");
    const when = el("time", "topic__log-time", absolute.format(new Date(entry.at)));
    when.dateTime = entry.at;
    const state = el("span", "topic__log-status", STATUS_LABELS[entry.status] ?? entry.status);
    row.append(when, " · ", state);
    if (entry.note) {
        const note = el("span", "topic__log-note");
        note.append(richText(entry.note));
        row.append(" · ", note);
    }
    return row;
}

function fillHistory(list, topic) {
    const newestFirst = [...topic.log].reverse();
    let shown = 0;
    const more = el("li", "topic__log-more");
    const button = el("button", "button button--quiet");
    button.type = "button";
    more.append(button);
    const showMore = () => {
        const next = Math.min(newestFirst.length, shown + HISTORY_PAGE);
        for (const entry of newestFirst.slice(shown, next)) list.insertBefore(logRow(entry), more);
        shown = next;
        historyShown.set(topic.id, shown);
        const left = newestFirst.length - shown;
        more.hidden = left === 0;
        button.textContent = `Show ${Math.min(left, HISTORY_PAGE)} older`;
    };
    list.append(more);
    const remembered = historyShown.get(topic.id) ?? HISTORY_PAGE;
    while (shown < Math.min(remembered, newestFirst.length) || shown === 0) {
        showMore();
        if (shown >= newestFirst.length) break;
    }
    button.addEventListener("click", showMore);
    new IntersectionObserver(
        (seen) => {
            if (seen.some((s) => s.isIntersecting) && !more.hidden) showMore();
        },
        { root: list, rootMargin: "0px 0px 48px 0px" },
    ).observe(more);
}

// History opens like water filling a channel: the log grows to its height while
// entries drift in one after another. Closing reverses it more quickly. With
// reduced motion the native instant toggle is kept.
const calm = matchMedia("(prefers-reduced-motion: reduce)");
function toggleHistory(event, details, list) {
    if (calm.matches) return;
    event.preventDefault();
    if (details.dataset.animating) return;
    details.dataset.animating = "true";
    const done = () => {
        delete details.dataset.animating;
        list.style.overflow = "";
    };
    list.style.overflow = "hidden";
    if (!details.open) {
        details.open = true;
        const height = list.offsetHeight;
        const ease = "cubic-bezier(0.22, 1, 0.36, 1)";
        list.animate(
            [{ height: "0px", marginTop: "0px" }, { height: `${height}px`, marginTop: "6px" }],
            { duration: 320, easing: ease },
        ).finished.then(done, done);
        // Top to bottom. Every row animates so none pops in early; rows past
        // the first few share the last delay so long logs still settle quickly.
        [...list.children].forEach((row, i) =>
            row.animate(
                [{ opacity: 0, transform: "translateY(-3px)" }, { opacity: 1, transform: "none" }],
                { duration: 260, delay: 40 + Math.min(i, 8) * 35, easing: ease, fill: "backwards" },
            ),
        );
    } else {
        details.dataset.closing = "true";
        const height = list.offsetHeight;
        list.animate(
            [{ height: `${height}px`, marginTop: "6px", opacity: 1 }, { height: "0px", marginTop: "0px", opacity: 0 }],
            { duration: 200, easing: "cubic-bezier(0.4, 0, 1, 1)" },
        ).finished.then(() => {
            details.open = false;
            delete details.dataset.closing;
            done();
        }, done);
    }
}

// Seeding hands off to the agent, which can take a while to read the history.
// The button stays disabled until proposals arrive (the empty state then hides).
// While Copilot seeds, the empty state becomes a loader drawn from the Streams
// mark. It stays until the first proposal arrives; after a few minutes it offers
// to ask again, since the agent may be busy or may have found nothing to seed.
const SEED_WAIT_MS = 3 * 60 * 1000;
let seedingSince = 0;
let seedTimer;

function showSeeding(since) {
    seedingSince = since;
    $("seed-area").hidden = true;
    $("empty-intro").hidden = true;
    $("seeding").hidden = false;
    const slow = Date.now() - since > SEED_WAIT_MS;
    $("seed-retry").hidden = !slow;
    $("seeding-status").textContent = slow ? "Still waiting on Copilot" : "Gathering your streams…";
    $("seeding-hint").textContent = slow
        ? "Copilot may be busy, or found nothing ongoing."
        : "You'll approve each one.";
    clearTimeout(seedTimer);
    if (!slow) seedTimer = setTimeout(() => seedingSince && showSeeding(seedingSince), since + SEED_WAIT_MS - Date.now() + 50);
}

function hideSeeding() {
    seedingSince = 0;
    clearTimeout(seedTimer);
    $("seeding").hidden = true;
    $("empty-intro").hidden = false;
    $("seed-area").hidden = readOnly;
}

async function requestSeed() {
    showSeeding(Date.now());
    try {
        await post("/actions", { action: "seed" });
        $("announcer").textContent = "Asked Copilot to seed streams";
        $("error").textContent = "";
    } catch (error) {
        hideSeeding();
        // Each session runs its own Streams process, and the panel's files are
        // read from disk, so an older process can serve a newer panel.
        $("error").textContent =
            error.code === "unknown_action"
                ? "This session is running an older Streams. Ask Copilot to reload extensions here, then try again."
                : `Couldn't ask Copilot to seed: ${error.message}`;
    }
}
$("seed").addEventListener("click", requestSeed);
$("seed-retry").addEventListener("click", requestSeed);

// Seeding proposes several streams at once; approving them should take one click.
let pendingProposals = [];
$("approve-all").addEventListener("click", async () => {
    const batch = pendingProposals;
    try {
        for (const topic of batch) await post("/actions", { action: "approve", id: topic.id });
        $("announcer").textContent = `${batch.length} streams approved`;
        $("error").textContent = "";
    } catch (error) {
        $("error").textContent = `Couldn't approve every stream: ${error.message}`;
    }
});

// ---------------------------------------------------------------------------
// Card menu: rename, archive or restore, delete

let openMenu;

function closeMenu({ focus = true } = {}) {
    if (!openMenu) return;
    const { menu, button, card } = openMenu;
    openMenu = undefined;
    menu.remove();
    button.setAttribute("aria-expanded", "false");
    delete card.dataset.busy;
    if (focus) button.focus();
    flushPendingRender();
}

function menuItem(label, onSelect, className = "") {
    const item = el("button", `menu__item ${className}`.trim(), label);
    item.type = "button";
    item.setAttribute("role", "menuitem");
    item.addEventListener("click", onSelect);
    return item;
}

function showMenu(topic, button, card) {
    if (openMenu?.button === button) {
        closeMenu();
        return;
    }
    closeMenu({ focus: false });
    const menu = el("div", "popover menu");
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", `${topic.title} actions`);

    const fill = (items) => {
        menu.replaceChildren(...items);
        menu.querySelector("button")?.focus();
    };
    const confirmDelete = () => {
        const prompt = el("p", "menu__prompt", "Delete this stream and its history?");
        fill([
            prompt,
            menuItem("Delete", () => {
                closeMenu({ focus: false });
                act("delete", { id: topic.id }, `${topic.title} deleted`);
            }, "menu__item--danger"),
            menuItem("Cancel", () => closeMenu()),
        ]);
    };

    const items = [];
    if (!topic.archived) items.push(menuItem("Rename", () => {
        closeMenu({ focus: false });
        startRename(topic, card);
    }));
    if (topic.archived) {
        items.push(menuItem("Restore", () => {
            closeMenu({ focus: false });
            act("restore", { id: topic.id }, `${topic.title} restored`);
        }));
    } else if (!topic.proposed) {
        items.push(menuItem("Archive", () => {
            closeMenu({ focus: false });
            act("archive", { id: topic.id }, `${topic.title} archived`);
        }));
    }
    items.push(menuItem("Delete…", confirmDelete, "menu__item--danger"));

    button.after(menu);
    button.setAttribute("aria-expanded", "true");
    card.dataset.busy = "menu";
    openMenu = { menu, button, card };
    fill(items);
}

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
        if (openMenu) closeMenu();
        else if (!$("settings").hidden) toggleSettings(false);
        return;
    }
    if (!openMenu || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
    const items = [...openMenu.menu.querySelectorAll("button")];
    const index = items.indexOf(document.activeElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    items[(index + step + items.length) % items.length]?.focus();
    event.preventDefault();
});

document.addEventListener("pointerdown", (event) => {
    if (openMenu && !openMenu.menu.contains(event.target) && event.target !== openMenu.button) {
        closeMenu({ focus: false });
    }
    if (!$("settings").hidden && !event.target.closest(".popover-anchor")) toggleSettings(false);
});

function startRename(topic, card) {
    const title = card.querySelector(".topic__title");
    const form = el("form", "rename");
    const input = el("input", "rename__input");
    input.value = topic.title;
    input.maxLength = 80;
    input.setAttribute("aria-label", "Stream title");
    form.append(input);
    title.replaceWith(form);
    card.dataset.busy = "rename";
    input.focus();
    input.select();

    let done = false;
    const finish = (save) => {
        if (done) return;
        done = true;
        const next = input.value.trim();
        delete card.dataset.busy;
        form.replaceWith(title);
        // Leaving the rename by clicking into the chat must not pull focus back.
        if (document.hasFocus()) card.querySelector(".menu-button")?.focus();
        if (save && next && next !== topic.title) {
            title.lastChild.textContent = next;
            act("rename", { id: topic.id, title: next }, `Renamed to ${next}`);
        }
        flushPendingRender();
    };
    form.addEventListener("submit", (event) => {
        event.preventDefault();
        finish(true);
    });
    input.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
            event.stopPropagation();
            finish(false);
        }
    });
    input.addEventListener("blur", () => finish(true));
}

// ---------------------------------------------------------------------------
// Cards

function buildCard(topic) {
    const item = el("li", "topic");
    item.dataset.id = topic.id;
    item.dataset.status = topic.status;
    if (topic.proposed) item.classList.add("topic--proposed");

    const article = el("article");
    article.setAttribute("aria-labelledby", `title-${topic.id}`);

    const head = el("div", "topic__head");
    const title = el("h2", "topic__title");
    title.id = `title-${topic.id}`;
    title.append(el("span", `dot dot--${dotState(topic)}`), topic.title);
    title.firstChild.setAttribute("aria-hidden", "true");
    // The timestamp sits beside the status so each iteration reads as one line:
    // what state it is in and how fresh that is. Screen readers hear the prefix.
    const time = el("time", "topic__time");
    time.dateTime = topic.updatedAt;
    time.title = absolute.format(new Date(topic.updatedAt));
    time.append(el("span", "visually-hidden", `${topic.proposed ? "Proposed" : "Updated"} `), el("span", "topic__ago", ago(topic.updatedAt, "short")));
    const line = el("div", "topic__line");
    const state = el("div", "topic__state");
    state.append(time, statusChip(topic));
    line.append(title, state);
    head.append(line);
    if (!readOnly) {
        const anchor = el("div", "popover-anchor");
        const button = el("button", "icon-button menu-button");
        button.type = "button";
        button.setAttribute("aria-haspopup", "menu");
        button.setAttribute("aria-expanded", "false");
        button.setAttribute("aria-label", `Actions for ${topic.title}`);
        button.innerHTML =
            '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><g fill="currentColor">' +
            '<circle cx="3.5" cy="8" r="1.3"/><circle cx="8" cy="8" r="1.3"/><circle cx="12.5" cy="8" r="1.3"/></g></svg>';
        button.addEventListener("click", () => showMenu(topic, button, item));
        anchor.append(button);
        head.append(anchor);
    }
    const summary = el("p", "topic__summary");
    summary.append(richText(topic.summary));
    article.append(head, summary);

    if (topic.proposed) {
        if (topic.reason) {
            const reason = el("p", "topic__reason");
            reason.append(el("span", "topic__reason-label", "Why: "), richText(topic.reason));
            article.append(reason);
        }
        if (!readOnly) {
            const actions = el("div", "topic__actions");
            const approve = el("button", "button button--primary", "Approve");
            approve.type = "button";
            approve.addEventListener("click", () => act("approve", { id: topic.id }, `${topic.title} approved`));
            const decline = el("button", "button", "Decline");
            decline.type = "button";
            decline.addEventListener("click", () => act("decline", { id: topic.id }, `${topic.title} declined`));
            actions.append(approve, decline);
            article.append(actions);
        }
    }

    const meta = el("p", "topic__meta");
    if (topic.declined) meta.append(el("span", "", "Declined"));
    if (meta.childElementCount) article.append(meta);

    // Newest first: the card shows where the stream is now; history is secondary.
    if (topic.log?.length) {
        const history = el("details", "topic__history");
        const label = el("summary");
        const chevron = el("span", "topic__chevron");
        chevron.setAttribute("aria-hidden", "true");
        chevron.innerHTML =
            '<svg viewBox="0 0 12 12" width="12" height="12"><path d="M4.5 2.75 7.75 6 4.5 9.25" ' +
            'fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        label.append(chevron, `History (${topic.log.length})`);
        label.addEventListener("click", (event) => toggleHistory(event, history, entries));
        const entries = el("ol", "topic__log");
        entries.setAttribute("role", "list");
        entries.setAttribute("aria-label", `History of ${topic.title}`);
        entries.tabIndex = 0;
        fillHistory(entries, topic);
        history.append(label, entries);
        article.append(history);
    }

    item.append(article);
    return item;
}

const signatureOf = (topic) =>
    JSON.stringify([
        topic.title,
        topic.summary,
        topic.status,
        topic.updatedAt,
        topic.archived,
        topic.proposed,
        topic.declined,
        topic.reason,
        topic.log,
        readOnly,
    ]);

// Append new topics at the end and swap changed cards in place. Existing
// cards never move, so a late update can't shuffle what the person is reading.
// A card the person is renaming or has a menu open on is left alone until
// they finish.
function renderList(list, topics, animate, statusChanges) {
    const seen = new Set();
    let deferred = false;
    for (const topic of topics) {
        seen.add(topic.id);
        const signature = signatureOf(topic);
        const known = cards.get(topic.id);
        if (known && known.signature === signature && known.element.parentElement === list) continue;
        if (known?.element.dataset.busy) {
            deferred = true;
            continue;
        }
        const card = buildCard(topic);
        const oldHistory = known?.element.querySelector(".topic__history");
        if (oldHistory?.open) {
            const history = card.querySelector(".topic__history");
            if (history) {
                history.open = true;
                const scroll = oldHistory.querySelector(".topic__log")?.scrollTop ?? 0;
                requestAnimationFrame(() => (history.querySelector(".topic__log").scrollTop = scroll));
            }
        }
        if (animate && known) card.classList.add("topic--changed");
        if (animate && known && known.status !== topic.status) {
            statusChanges.push(`${topic.title}: ${STATUS_LABELS[topic.status] ?? topic.status}`);
        }
        // Only restore focus if the person is using the panel right now. The
        // panel's last-clicked element stays "active" after they move to the
        // chat, and focusing it then would pull focus out of the chat box.
        if (document.hasFocus() && known?.element.contains(document.activeElement)) focusAfterRender ??= topic.id;
        if (known && known.element.parentElement === list) known.element.replaceWith(card);
        else {
            known?.element.remove();
            list.append(card);
        }
        cards.set(topic.id, { element: card, signature, status: topic.status });
    }
    return { seen, deferred };
}

// After the person acts on a card, keep keyboard focus with that card even
// though the server's update rebuilds it, or moves it to another list.
let focusAfterRender;

let pendingRender = false;
function flushPendingRender() {
    if (pendingRender && lastPayload && !document.querySelector(".topic[data-busy]")) {
        pendingRender = false;
        render(lastPayload);
    }
}

function render(payload, { animate = true } = {}) {
    lastPayload = payload;
    $("sample-banner").hidden = !payload.sample;
    const error = $("error");
    if (!payload.ok) {
        error.textContent = `Streams couldn't read this session's topics (${payload.error.code}). Showing nothing rather than stale data.`;
        return;
    }
    readOnly = payload.readOnly !== false;

    const topics = payload.state.topics;
    const proposals = topics.filter((t) => t.proposed && !t.archived);
    const active = topics.filter((t) => !t.proposed && !t.archived);
    const archived = topics.filter((t) => t.archived);

    const statusChanges = [];
    const results = [
        renderList($("proposal-topics"), proposals, animate, statusChanges),
        renderList($("topics"), active, animate, statusChanges),
        renderList($("archived-topics"), archived, animate, statusChanges),
    ];
    pendingRender = results.some((r) => r.deferred);
    const seen = new Set(results.flatMap((r) => [...r.seen]));
    if (statusChanges.length) $("announcer").textContent = statusChanges.join(". ");
    for (const [id, card] of cards) {
        if (!seen.has(id) && !card.element.dataset.busy) {
            card.element.remove();
            cards.delete(id);
        }
    }

    $("proposals").hidden = proposals.length === 0;
    $("approve-all").hidden = readOnly || proposals.length < 2;
    const anyTopics = topics.length > 0;
    const requested = Number(payload.state.seedRequestedAt) || 0;
    if (anyTopics) {
        if (seedingSince) $("announcer").textContent = "Copilot proposed streams for you to review";
        hideSeeding();
    } else if (seedingSince || (requested && Date.now() - requested < 2 * SEED_WAIT_MS)) {
        showSeeding(seedingSince || requested);
    } else {
        $("seed-area").hidden = readOnly;
    }
    pendingProposals = proposals;
    $("empty").hidden = active.length + proposals.length > 0;
    $("active-count").textContent = String(active.length + proposals.length);
    $("archived-count").textContent = String(archived.length);
    $("archived-empty").hidden = archived.length > 0;
    renderFreshness();
    currents?.refresh();

    // Never take focus while the person is typing elsewhere, such as the chat.
    if (focusAfterRender && !document.hasFocus()) focusAfterRender = undefined;
    if (focusAfterRender && !document.querySelector(".topic[data-busy]")) {
        const card = cards.get(focusAfterRender)?.element;
        const button = card?.querySelector(".menu-button");
        // A card that moved to the other tab can't hold focus, so that tab
        // does; a deleted card hands focus back to the list.
        const hiddenPanel = card?.closest(".tabpanel[hidden]");
        const target = hiddenPanel ? $(hiddenPanel.getAttribute("aria-labelledby")) : button;
        if (target) target.focus();
        else if (!card) document.querySelector("main").focus();
        else return;
        focusAfterRender = undefined;
    }
}

function renderFreshness() {
    if (!lastPayload?.ok) return;
    const latest = lastPayload.state.topics.map((t) => t.updatedAt).sort().at(-1);
    $("freshness").textContent = latest
        ? `Last change ${ago(latest)}. Updated when the orchestrator processes new information.`
        : "Updated when the orchestrator processes new information.";
    for (const time of document.querySelectorAll(".topic__time")) {
        time.querySelector(".topic__ago").textContent = ago(time.dateTime, "short");
    }
}

// ---------------------------------------------------------------------------
// Tabs: Active and Archived, so a long archive never buries current work.

const tabs = [$("tab-active"), $("tab-archived")];

function selectTab(tab, { focus = false } = {}) {
    closeMenu({ focus: false });
    for (const each of tabs) {
        const selected = each === tab;
        each.setAttribute("aria-selected", String(selected));
        each.tabIndex = selected ? 0 : -1;
        $(each.getAttribute("aria-controls")).hidden = !selected;
    }
    if (focus) tab.focus();
    currents?.refresh();
}

for (const tab of tabs) {
    tab.addEventListener("click", () => selectTab(tab));
    tab.addEventListener("keydown", (event) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (event.key === "Home" || event.key === "End") {
            selectTab(event.key === "Home" ? tabs[0] : tabs.at(-1), { focus: true });
        } else if (step) {
            selectTab(tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length], { focus: true });
        } else return;
        event.preventDefault();
    });
}

// ---------------------------------------------------------------------------
// Theme and settings

const root = document.documentElement;
const darkQuery = matchMedia("(prefers-color-scheme: dark)");

function applyTheme() {
    const pref = preferences.theme;
    const host = root.getAttribute("data-color-mode");
    const dark =
        pref === "dark" || (pref === "system" && (host === "dark" || (host !== "light" && darkQuery.matches)));
    root.dataset.theme = dark ? "dark" : "light";
    if (pref === "system") delete root.dataset.themeForced;
    else root.dataset.themeForced = pref;
    currents?.refresh();
}

// The app can switch themes while the panel is open.
new MutationObserver(applyTheme).observe(root, { attributes: true, attributeFilter: ["data-color-mode"] });
darkQuery.addEventListener("change", applyTheme);

function toggleSettings(open) {
    const panel = $("settings");
    const button = $("settings-button");
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open) panel.querySelector(`input[value="${preferences.theme}"]`)?.focus();
    else button.focus();
}

function syncSettings() {
    for (const input of document.querySelectorAll('input[name="theme"]')) {
        input.checked = input.value === preferences.theme;
    }
    $("currents-toggle").checked = preferences.currents;
}

async function savePreferences(patch) {
    preferences = { ...preferences, ...patch };
    applyTheme();
    currents?.setEnabled(preferences.currents);
    try {
        preferences = (await post("/preferences", patch)).preferences;
    } catch (error) {
        $("error").textContent = `Couldn't save display settings: ${error.message}`;
    }
}

$("settings-button").addEventListener("click", () => toggleSettings($("settings").hidden));
for (const input of document.querySelectorAll('input[name="theme"]')) {
    input.addEventListener("change", () => input.checked && savePreferences({ theme: input.value }));
}
$("currents-toggle").addEventListener("change", (event) => savePreferences({ currents: event.target.checked }));

// ---------------------------------------------------------------------------
// Start

async function start() {
    try {
        preferences = { ...preferences, ...(await (await fetch("/preferences")).json()) };
    } catch {
        // Defaults are fine if preferences can't be read.
    }
    syncSettings();
    applyTheme();

    currents = startCurrents($("currents"), {
        enabled: preferences.currents,
        isDark: () => root.dataset.theme === "dark",
        // Only streams that are actively moving carry a current.
        targets: () =>
            document.querySelectorAll(CURRENT_STATES.map((state) => `#topics .topic[data-status="${state}"]`).join(", ")),
    });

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
    setInterval(renderFreshness, 30_000);
}

start();
