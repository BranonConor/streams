// Streams topic store: the host-independent domain contract.
//
// The orchestrator owns the meaning of each topic; this module only validates,
// persists and broadcasts the state it is given. Nothing here depends on
// Copilot APIs so another host adapter could reuse it unchanged.

import { visibleText } from "./links.mjs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

export const SCHEMA_VERSION = 1;
export const STATUSES = ["pending", "in_progress", "needs_input", "blocked", "completed"];

export const LIMITS = {
    title: 80,
    summary: 240,
    sessionIds: 20,
    sessionId: 200,
    topics: 200,
    note: 120,
    reason: 160,
    log: 200,
};

/** Error with a stable machine-readable code the orchestrator can act on. */
export class TopicStoreError extends Error {
    constructor(code, message, details) {
        super(message);
        this.name = "TopicStoreError";
        this.code = code;
        this.details = details;
    }
}

const fail = (code, message, details) => {
    throw new TopicStoreError(code, message, details);
};

function cleanText(value, field, max) {
    if (typeof value !== "string") fail("invalid_input", `${field} must be a string.`);
    const text = value.replace(/\s+/g, " ").trim();
    if (!text) fail("invalid_input", `${field} must not be empty.`);
    // Link addresses are hidden on the card, so they don't count toward the
    // limit. The raw cap keeps a pile of long links from bloating the file.
    if (text.length > max * 8) fail("invalid_input", `${field} has too many or too long links.`);
    // The agent reads this error, so tell it how to fix the text, not just the limit.
    if (visibleText(text).length > max) {
        fail("invalid_input", `${field} must be ${max} characters or fewer. Say it shorter, in plain words a busy person gets at a glance.`);
    }
    return text;
}

function cleanStatus(value) {
    if (!STATUSES.includes(value)) {
        fail("invalid_status", `status must be one of: ${STATUSES.join(", ")}.`);
    }
    return value;
}

function cleanSessionIds(value) {
    if (!Array.isArray(value)) fail("invalid_input", "sessionIds must be an array of strings.");
    if (value.length > LIMITS.sessionIds) {
        fail("invalid_input", `sessionIds may contain at most ${LIMITS.sessionIds} entries.`);
    }
    const ids = value.map((id) => cleanText(id, "sessionIds entry", LIMITS.sessionId));
    return [...new Set(ids)];
}

function cleanTimestamp(value, field) {
    if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
        fail("invalid_input", `${field} must be an ISO 8601 timestamp.`);
    }
    return new Date(value).toISOString();
}

/** Titles that only differ by case, spacing or punctuation are the same subject. */
export function normalizeTitle(title) {
    return title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function slugify(title) {
    const slug = title
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40)
        .replace(/-+$/g, "");
    return slug || "topic";
}

const sameList = (a, b) => a.length === b.length && a.every((item, i) => item === b[i]);

function emptyState(sessionId) {
    return { schemaVersion: SCHEMA_VERSION, orchestratorSessionId: sessionId, topics: [] };
}

const isText = (value) => typeof value === "string" && value.length > 0;
const isTime = (value) => typeof value === "string" && !Number.isNaN(Date.parse(value));

const isValidEntry = (entry) =>
    entry !== null &&
    typeof entry === "object" &&
    isTime(entry.at) &&
    STATUSES.includes(entry.status) &&
    (entry.note === undefined || isText(entry.note));

// A hand-edited or truncated record would otherwise surface later as a confusing
// TypeError deep inside list() or update().
function isValidTopic(topic) {
    return (
        topic !== null &&
        typeof topic === "object" &&
        isText(topic.id) &&
        isText(topic.title) &&
        isText(topic.summary) &&
        STATUSES.includes(topic.status) &&
        Array.isArray(topic.sessionIds) &&
        topic.sessionIds.every(isText) &&
        isTime(topic.createdAt) &&
        isTime(topic.updatedAt) &&
        (topic.observedAt === undefined || isTime(topic.observedAt)) &&
        (topic.archived === undefined || typeof topic.archived === "boolean") &&
        (topic.proposed === undefined || typeof topic.proposed === "boolean") &&
        (topic.declined === undefined || typeof topic.declined === "boolean") &&
        (topic.reason === undefined || isText(topic.reason)) &&
        (topic.log === undefined || (Array.isArray(topic.log) && topic.log.every(isValidEntry)))
    );
}

function checkLoadedState(state, sessionId, filePath) {
    if (!state || typeof state !== "object" || !Array.isArray(state.topics)) {
        fail("corrupt_state", `Topic file is not valid Streams state: ${filePath}`);
    }
    if (state.schemaVersion !== SCHEMA_VERSION) {
        fail("unsupported_schema", `Unsupported schemaVersion ${state.schemaVersion} in ${filePath}`);
    }
    // A file from another conversation must never be shown or edited here.
    if (state.orchestratorSessionId !== sessionId) {
        fail(
            "session_mismatch",
            `Topic file belongs to session ${state.orchestratorSessionId}, not ${sessionId}.`,
        );
    }
    const badIndex = state.topics.findIndex((topic) => !isValidTopic(topic));
    if (badIndex !== -1) {
        fail("corrupt_state", `Topic record ${badIndex} is malformed in ${filePath}`);
    }
    return state;
}

// One queue per file, shared by every store in this process, so two stores
// pointed at the same file can't read-modify-write over each other.
const fileQueues = new Map();

/**
 * Create a store bound to one orchestrator session and one file.
 *
 * Every operation re-reads the file inside a per-file queue, so concurrent
 * tool calls never interleave and no store works from a stale copy. Each
 * write lands via temp-file rename so a crash can't leave half a file.
 * A mutation only resolves after its state is on disk.
 */
export function createTopicStore({ filePath, sessionId, now = () => new Date() }) {
    if (!filePath) throw new Error("filePath is required");
    if (!sessionId) throw new Error("sessionId is required");

    const queueKey = resolve(filePath);
    let state;
    const listeners = new Set();

    const timestamp = () => now().toISOString();

    async function load() {
        let raw;
        try {
            raw = await readFile(filePath, "utf8");
        } catch (error) {
            if (error.code === "ENOENT") {
                state = emptyState(sessionId);
                return state;
            }
            throw error;
        }
        let parsed;
        try {
            parsed = JSON.parse(raw);
        } catch {
            fail("corrupt_state", `Topic file is not valid JSON: ${filePath}`);
        }
        state = checkLoadedState(parsed, sessionId, filePath);
        return state;
    }

    async function persist(next) {
        await mkdir(dirname(filePath), { recursive: true });
        const temp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
        await writeFile(temp, `${JSON.stringify(next, null, 2)}\n`, "utf8");
        await rename(temp, filePath);
        state = next;
        for (const listener of listeners) {
            try {
                listener(snapshot());
            } catch {
                // A broken view must not fail the orchestrator's mutation.
            }
        }
    }

    function snapshot() {
        return structuredClone(state ?? emptyState(sessionId));
    }

    function serialized(work) {
        const run = (fileQueues.get(queueKey) ?? Promise.resolve()).then(work);
        const tail = run.catch(() => {});
        fileQueues.set(queueKey, tail);
        // Drop the entry once idle so the map doesn't grow with every file.
        tail.then(() => {
            if (fileQueues.get(queueKey) === tail) fileQueues.delete(queueKey);
        });
        return run;
    }

    function findTopic(current, id) {
        if (typeof id !== "string" || !id) fail("invalid_input", "id is required.");
        const topic = current.topics.find((item) => item.id === id);
        if (!topic) fail("unknown_topic", `No topic with id "${id}". Call list_topics first.`);
        return topic;
    }

    function uniqueId(current, title) {
        const base = slugify(title);
        const taken = new Set(current.topics.map((topic) => topic.id));
        if (!taken.has(base)) return base;
        let n = 2;
        while (taken.has(`${base}-${n}`)) n += 1;
        return `${base}-${n}`;
    }

    function withEntry(topic, at, note) {
        return { ...topic, log: [...(topic.log ?? []), { at, status: topic.status, note }].slice(-LIMITS.log) };
    }

    // Apply one change to one topic under the file queue. Returning undefined
    // from change means "nothing to do", which writes nothing.
    function mutateTopic(id, change) {
        return serialized(async () => {
            const current = await load();
            const topic = findTopic(current, id);
            const next = change(topic, timestamp(), current);
            if (!next) return { changed: false, topic: structuredClone(topic) };
            await persist({
                ...current,
                topics: current.topics.map((item) => (item.id === topic.id ? next : item)),
            });
            return { changed: true, topic: structuredClone(next) };
        });
    }

    const api = {
        sessionId,
        filePath,

        async list({ includeArchived = false } = {}) {
            await serialized(load);
            const topics = snapshot().topics;
            return includeArchived ? topics : topics.filter((topic) => !topic.archived);
        },

        async state() {
            await serialized(load);
            return snapshot();
        },

        create(input = {}, { proposed = false } = {}) {
            return serialized(async () => {
                const current = await load();
                const title = cleanText(input.title, "title", LIMITS.title);
                const summary = cleanText(input.summary, "summary", LIMITS.summary);
                const status = cleanStatus(input.status ?? "pending");
                const sessionIds = cleanSessionIds(input.sessionIds ?? []);
                const observedAt =
                    input.observedAt === undefined ? undefined : cleanTimestamp(input.observedAt, "observedAt");
                const note = input.note === undefined ? undefined : cleanText(input.note, "note", LIMITS.note);
                const reason =
                    input.reason === undefined ? undefined : cleanText(input.reason, "reason", LIMITS.reason);

                const key = normalizeTitle(title);
                const existing = current.topics.find(
                    (topic) => !topic.archived && normalizeTitle(topic.title) === key,
                );
                if (existing) {
                    fail(
                        "duplicate_topic",
                        `An active topic for "${existing.title}" already exists (id "${existing.id}"). Update it instead.`,
                        { topic: structuredClone(existing) },
                    );
                }
                if (current.topics.length >= LIMITS.topics) {
                    fail("too_many_topics", `A session may hold at most ${LIMITS.topics} topics.`);
                }

                const at = timestamp();
                const topic = {
                    id: uniqueId(current, title),
                    title,
                    summary,
                    status,
                    sessionIds,
                    createdAt: at,
                    updatedAt: at,
                };
                if (observedAt) topic.observedAt = observedAt;
                if (note) topic.log = [{ at, status, note }];
                if (proposed) topic.proposed = true;
                if (reason) topic.reason = reason;

                await persist({ ...current, topics: [...current.topics, topic] });
                return { changed: true, topic: structuredClone(topic) };
            });
        },

        update(input = {}) {
            return serialized(async () => {
                const current = await load();
                const topic = findTopic(current, input.id);
                const patch = {};
                if (input.title !== undefined) patch.title = cleanText(input.title, "title", LIMITS.title);
                if (input.summary !== undefined) {
                    patch.summary = cleanText(input.summary, "summary", LIMITS.summary);
                }
                if (input.status !== undefined) patch.status = cleanStatus(input.status);
                if (input.sessionIds !== undefined) patch.sessionIds = cleanSessionIds(input.sessionIds);
                const note = input.note === undefined ? undefined : cleanText(input.note, "note", LIMITS.note);
                if (Object.keys(patch).length === 0 && !note) {
                    fail("invalid_input", "Provide at least one of title, summary, status, sessionIds or note.");
                }

                // Arrival order is not event order. A report about an earlier
                // moment must not silently replace newer understanding.
                let observedAt;
                if (input.observedAt !== undefined) {
                    observedAt = cleanTimestamp(input.observedAt, "observedAt");
                    if (topic.observedAt && Date.parse(observedAt) < Date.parse(topic.observedAt)) {
                        fail(
                            "stale_report",
                            `This report (${observedAt}) is older than the topic's latest evidence (${topic.observedAt}). ` +
                                "Reconcile it with the current state; omit observedAt to apply a deliberate correction.",
                            { topic: structuredClone(topic) },
                        );
                    }
                }

                if (patch.title !== undefined && normalizeTitle(patch.title) !== normalizeTitle(topic.title)) {
                    const clash = current.topics.find(
                        (other) =>
                            other.id !== topic.id &&
                            !other.archived &&
                            normalizeTitle(other.title) === normalizeTitle(patch.title),
                    );
                    if (clash) {
                        fail("duplicate_topic", `Another active topic is already titled "${clash.title}" (id "${clash.id}").`);
                    }
                }

                const fieldsChanged = Object.entries(patch).some(([field, value]) =>
                    Array.isArray(value) ? !sameList(value, topic[field]) : value !== topic[field],
                );
                const lastEntry = topic.log?.[topic.log.length - 1];
                const status = patch.status ?? topic.status;
                // A repeated note with the same status is a retry, not a new iteration.
                const newNote = note !== undefined && !(lastEntry?.note === note && lastEntry.status === status);
                const changed = fieldsChanged || newNote;
                if (!changed) {
                    // Keep newer evidence even when nothing visible changed, so a
                    // later report from in between can't roll the topic back.
                    const newer =
                        observedAt &&
                        (!topic.observedAt || Date.parse(observedAt) > Date.parse(topic.observedAt));
                    if (!newer) return { changed: false, topic: structuredClone(topic) };
                    const next = { ...topic, observedAt };
                    await persist({
                        ...current,
                        topics: current.topics.map((item) => (item.id === topic.id ? next : item)),
                    });
                    return { changed: false, topic: structuredClone(next) };
                }

                const at = timestamp();
                const next = { ...topic, ...patch, updatedAt: at };
                if (observedAt) next.observedAt = observedAt;
                // The log is the iteration history of one stream: an entry per note
                // or status change, oldest first, capped so cards stay light.
                if (newNote || status !== topic.status) {
                    const entry = { at, status };
                    if (note !== undefined) entry.note = note;
                    next.log = [...(topic.log ?? []), entry].slice(-LIMITS.log);
                }
                await persist({
                    ...current,
                    topics: current.topics.map((item) => (item.id === topic.id ? next : item)),
                });
                return { changed: true, topic: structuredClone(next) };
            });
        },

        archive(input = {}) {
            return serialized(async () => {
                const current = await load();
                const topic = findTopic(current, input.id);
                if (topic.archived) return { changed: false, topic: structuredClone(topic) };
                const next = { ...topic, archived: true, updatedAt: timestamp() };
                await persist({
                    ...current,
                    topics: current.topics.map((item) => (item.id === topic.id ? next : item)),
                });
                return { changed: true, topic: structuredClone(next) };
            });
        },

        /**
         * Agent-facing: suggest a new stream. It shows on the panel as a
         * proposal and only becomes a real stream once the person approves it.
         */
        propose(input = {}) {
            return api.create(input, { proposed: true });
        },

        /** Person-facing: accept a proposal so it becomes a real stream. */
        approve(input = {}) {
            return mutateTopic(input.id, (topic, at) => {
                if (!topic.proposed) fail("not_proposed", `"${topic.title}" is not awaiting approval.`);
                const next = { ...topic, updatedAt: at };
                delete next.proposed;
                return withEntry(next, at, "Approved by you");
            });
        },

        /** Person-facing: turn a proposal down. It is kept, archived, so the agent can see the answer. */
        decline(input = {}) {
            return mutateTopic(input.id, (topic, at) => {
                if (!topic.proposed) fail("not_proposed", `"${topic.title}" is not awaiting approval.`);
                const next = { ...topic, archived: true, declined: true, updatedAt: at };
                delete next.proposed;
                return withEntry(next, at, "Declined by you");
            });
        },

        /** Person-facing: bring an archived or declined stream back to the active view. */
        restore(input = {}) {
            return mutateTopic(input.id, (topic, at, current) => {
                if (!topic.archived) return undefined;
                const clash = current.topics.find(
                    (other) =>
                        other.id !== topic.id &&
                        !other.archived &&
                        normalizeTitle(other.title) === normalizeTitle(topic.title),
                );
                if (clash) fail("duplicate_topic", `An active stream is already titled "${clash.title}".`);
                const next = { ...topic, updatedAt: at };
                delete next.archived;
                delete next.declined;
                return withEntry(next, at, "Restored by you");
            });
        },

        /** Person-facing: remove a stream entirely. Unlike archive, this keeps no history. */
        remove(input = {}) {
            return serialized(async () => {
                const current = await load();
                const topic = findTopic(current, input.id);
                await persist({ ...current, topics: current.topics.filter((item) => item.id !== topic.id) });
                return { changed: true, removed: structuredClone(topic) };
            });
        },

        /** Subscribe to persisted state. Returns an unsubscribe function. */
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
    return api;
}
