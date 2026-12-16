import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { createTopicStore, LIMITS } from "../extension/src/store.mjs";

const fixtures = JSON.parse(
    await readFile(new URL("../extension/fixtures/example-topics.json", import.meta.url), "utf8"),
);

// A controllable clock so timestamp assertions are deterministic.
function clock(start = "2026-12-16T19:00:00.000Z") {
    let ms = Date.parse(start);
    const now = () => new Date(ms);
    now.tick = (minutes = 1) => {
        ms += minutes * 60_000;
    };
    return now;
}

async function freshStore(sessionId = "root-session", now = clock()) {
    const dir = await mkdtemp(join(tmpdir(), "streams-test-"));
    const filePath = join(dir, "topics.json");
    return { store: createTopicStore({ filePath, sessionId, now }), filePath, now };
}

async function seed(store) {
    const ids = [];
    for (const topic of fixtures.topics) {
        const { topic: created } = await store.create({
            title: topic.title,
            summary: topic.summary,
            status: topic.status,
            sessionIds: topic.sessionIds,
        });
        ids.push(created.id);
    }
    return ids;
}

const rejects = (promise, code) => assert.rejects(promise, (error) => error.code === code);

test("three topics get distinct, stable ids in creation order", async () => {
    const { store } = await freshStore();
    const ids = await seed(store);
    assert.deepEqual(ids, ["authentication", "database-schema", "shared-components"]);
    assert.deepEqual((await store.list()).map((t) => t.id), ids);
});

test("an out-of-order report updates only its own topic and keeps positions", async () => {
    const { store, now } = await freshStore();
    const [a, b, c] = await seed(store);
    const before = await store.list();
    now.tick(5);

    await store.update({ id: b, summary: "Separate table chosen.", status: "in_progress" });

    const after = await store.list();
    assert.deepEqual(after.map((t) => t.id), [a, b, c]);
    assert.deepEqual(after[0], before[0]);
    assert.deepEqual(after[2], before[2]);
    assert.equal(after[1].status, "in_progress");
    assert.equal(after[1].updatedAt, "2026-12-16T19:05:00.000Z");
});

test("the same subject returning is rejected as a duplicate with the existing id", async () => {
    const { store } = await freshStore();
    await seed(store);
    await assert.rejects(
        store.create({ title: "  authentication ", summary: "Again" }),
        (error) => error.code === "duplicate_topic" && error.details.topic.id === "authentication",
    );
    assert.equal((await store.list()).length, 3);
});

test("a no-op update does not advance updatedAt or write", async () => {
    const { store, now, filePath } = await freshStore();
    const [a] = await seed(store);
    const onDisk = await readFile(filePath, "utf8");
    now.tick(10);

    const original = (await store.list())[0];
    const result = await store.update({ id: a, status: original.status, summary: original.summary });

    assert.equal(result.changed, false);
    assert.equal(result.topic.updatedAt, original.updatedAt);
    assert.equal(await readFile(filePath, "utf8"), onDisk);
});

test("invalid input returns clear, coded errors", async () => {
    const { store } = await freshStore();
    const [a] = await seed(store);
    await rejects(store.create({ title: "", summary: "x" }), "invalid_input");
    await rejects(store.create({ title: "New", summary: "   " }), "invalid_input");
    await rejects(store.create({ title: "New", summary: "x", status: "done" }), "invalid_status");
    await rejects(store.update({ id: "missing", status: "blocked" }), "unknown_topic");
    await rejects(store.update({ id: a }), "invalid_input");
    await rejects(store.update({ id: a, observedAt: "yesterday", status: "blocked" }), "invalid_input");
});

test("state survives a restart", async () => {
    const { store, filePath, now } = await freshStore();
    await seed(store);
    const reopened = createTopicStore({ filePath, sessionId: "root-session", now });
    assert.deepEqual(await reopened.list(), await store.list());
});

test("a different session never reads another session's file", async () => {
    const { store, filePath } = await freshStore();
    await seed(store);
    const intruder = createTopicStore({ filePath, sessionId: "other-session" });
    await rejects(intruder.list(), "session_mismatch");
    await rejects(intruder.create({ title: "Leak", summary: "x" }), "session_mismatch");
});

test("a late report about an earlier moment cannot overwrite newer evidence", async () => {
    const { store } = await freshStore();
    const [a] = await seed(store);
    await store.update({ id: a, status: "completed", summary: "Verified.", observedAt: "2026-12-16T19:30:00Z" });

    await assert.rejects(
        store.update({ id: a, status: "in_progress", summary: "Still migrating.", observedAt: "2026-12-16T19:20:00Z" }),
        (error) => error.code === "stale_report" && error.details.topic.status === "completed",
    );
    assert.equal((await store.list())[0].status, "completed");

    // Without observedAt the orchestrator can still make a deliberate correction.
    await store.update({ id: a, status: "blocked", summary: "Regression found after verification." });
    assert.equal((await store.list())[0].status, "blocked");
});

test("archiving hides a topic without deleting it and frees its title", async () => {
    const { store } = await freshStore();
    const [a] = await seed(store);
    await store.archive({ id: a });
    assert.deepEqual((await store.list()).map((t) => t.id), ["database-schema", "shared-components"]);
    assert.equal((await store.list({ includeArchived: true }))[0].archived, true);
    assert.equal((await store.archive({ id: a })).changed, false);

    const { topic } = await store.create({ title: "Authentication", summary: "Second phase." });
    assert.equal(topic.id, "authentication-2");
});

test("concurrent mutations are serialized and all persisted", async () => {
    const { store, filePath } = await freshStore();
    await Promise.all(
        Array.from({ length: 10 }, (_, i) => store.create({ title: `Stream ${i}`, summary: "Started." })),
    );
    const saved = JSON.parse(await readFile(filePath, "utf8"));
    assert.equal(saved.topics.length, 10);
    assert.equal(new Set(saved.topics.map((t) => t.id)).size, 10);
});

test("a corrupt file is reported and left untouched", async () => {
    const { filePath } = await freshStore();
    await writeFile(filePath, "{ not json");
    const store = createTopicStore({ filePath, sessionId: "root-session" });
    await rejects(store.create({ title: "A", summary: "B" }), "corrupt_state");
    assert.equal(await readFile(filePath, "utf8"), "{ not json");
});

test("subscribers see persisted state after each change", async () => {
    const { store } = await freshStore();
    const seen = [];
    store.subscribe((state) => seen.push(state.topics.length));
    await seed(store);
    assert.deepEqual(seen, [1, 2, 3]);
});

test("an unchanged update still records newer evidence so older reports stay stale", async () => {
    const { store, now } = await freshStore();
    const [a] = await seed(store);
    await store.update({ id: a, status: "in_progress", observedAt: "2026-12-16T19:10:00Z" });
    const before = (await store.list())[0];
    now.tick(10);

    const result = await store.update({ id: a, status: "in_progress", observedAt: "2026-12-16T19:30:00Z" });
    assert.equal(result.changed, false);
    assert.equal(result.topic.observedAt, "2026-12-16T19:30:00.000Z");
    assert.equal(result.topic.updatedAt, before.updatedAt);

    await rejects(
        store.update({ id: a, status: "blocked", observedAt: "2026-12-16T19:20:00Z" }),
        "stale_report",
    );
});

test("two stores on the same file never lose each other's writes", async () => {
    const { store, filePath, now } = await freshStore();
    await store.list();
    const other = createTopicStore({ filePath, sessionId: "root-session", now });
    await other.list();

    await store.create({ title: "First", summary: "From store one." });
    await other.create({ title: "Second", summary: "From store two." });
    await Promise.all([
        store.create({ title: "Third", summary: "x" }),
        other.create({ title: "Fourth", summary: "y" }),
    ]);

    const saved = JSON.parse(await readFile(filePath, "utf8"));
    assert.deepEqual(saved.topics.map((t) => t.title).sort(), ["First", "Fourth", "Second", "Third"]);
});

test("a malformed topic record is reported as corrupt state", async () => {
    const { filePath } = await freshStore();
    const state = {
        schemaVersion: 1,
        orchestratorSessionId: "root-session",
        topics: [{ id: "auth", title: "Auth", status: "pending" }],
    };
    await writeFile(filePath, JSON.stringify(state));
    const store = createTopicStore({ filePath, sessionId: "root-session" });
    await rejects(store.list(), "corrupt_state");
});

test("iterations append history entries to the same stream, newest kept", async () => {
    const { store, now } = await freshStore();
    const { topic } = await store.create({ title: "Build", summary: "Started.", status: "in_progress", note: "Kicked off" });
    now.tick();
    await store.update({ id: topic.id, status: "completed", summary: "Shipped.", note: "Pushed v1" });
    now.tick();
    // Reopening a completed stream records the status change even without a note.
    await store.update({ id: topic.id, status: "in_progress", summary: "Fixing review findings." });
    now.tick();
    const { topic: latest } = await store.update({ id: topic.id, note: "3 of 5 fixed" });

    assert.deepEqual(
        latest.log.map((entry) => [entry.status, entry.note]),
        [["in_progress", "Kicked off"], ["completed", "Pushed v1"], ["in_progress", undefined], ["in_progress", "3 of 5 fixed"]],
    );
    assert.equal((await store.list()).length, 1);
});

test("a repeated note is a no-op and history is capped", async () => {
    const { store, now } = await freshStore();
    const { topic } = await store.create({ title: "Testing", summary: "Running." });
    await store.update({ id: topic.id, note: "Retest" });
    now.tick();
    const repeat = await store.update({ id: topic.id, note: "Retest" });
    assert.equal(repeat.changed, false);

    const runs = LIMITS.log + 10;
    for (let i = 0; i < runs; i += 1) await store.update({ id: topic.id, note: `Run ${i}` });
    const [saved] = await store.list();
    assert.equal(saved.log.length, LIMITS.log);
    assert.equal(saved.log.at(-1).note, `Run ${runs - 1}`);
    await rejects(store.update({ id: topic.id, note: " " }), "invalid_input");
});

test("a proposed stream only becomes real when the person approves it", async () => {
    const { store } = await freshStore();
    const { topic } = await store.propose({ title: "Testing", summary: "Run it for real.", reason: "You asked to test it live." });
    assert.equal(topic.proposed, true);
    assert.equal(topic.reason, "You asked to test it live.");
    // A pending proposal still blocks a duplicate, so the agent can't re-propose it.
    await rejects(store.propose({ title: "testing", summary: "Again." }), "duplicate_topic");

    const { topic: approved } = await store.approve({ id: topic.id });
    assert.equal(approved.proposed, undefined);
    assert.equal(approved.log.at(-1).note, "Approved by you");
    await rejects(store.approve({ id: topic.id }), "not_proposed");
});

test("a declined proposal is archived and marked so the agent can see the answer", async () => {
    const { store } = await freshStore();
    const { topic } = await store.propose({ title: "Docs", summary: "Write docs." });
    const { topic: declined } = await store.decline({ id: topic.id });
    assert.equal(declined.archived, true);
    assert.equal(declined.declined, true);
    assert.equal(declined.proposed, undefined);
    assert.deepEqual(await store.list(), []);

    const { topic: restored } = await store.restore({ id: topic.id });
    assert.equal(restored.archived, undefined);
    assert.equal(restored.declined, undefined);
    assert.equal((await store.restore({ id: topic.id })).changed, false);
});

test("restore refuses to create a duplicate and remove deletes outright", async () => {
    const { store, filePath } = await freshStore();
    const { topic: first } = await store.create({ title: "Build", summary: "v1" });
    await store.archive({ id: first.id });
    await store.create({ title: "Build", summary: "v2" });
    await rejects(store.restore({ id: first.id }), "duplicate_topic");

    await store.remove({ id: first.id });
    const saved = JSON.parse(await readFile(filePath, "utf8"));
    assert.deepEqual(saved.topics.map((t) => t.id), ["build-2"]);
    await rejects(store.remove({ id: first.id }), "unknown_topic");
});

test("link addresses don't count toward text limits, but the words do", async () => {
    const dir = await mkdtemp(join(tmpdir(), "streams-links-"));
    const store = createTopicStore({ filePath: join(dir, "topics.json"), sessionId: "s", now: () => new Date() });
    const url = `https://github.com/org/repo/pull/1?${"x".repeat(150)}`;
    const { topic } = await store.create({ title: "Linked", status: "in_progress", summary: `${"a".repeat(LIMITS.summary - 20)} [Your PR](${url})` });
    assert.ok(topic.summary.includes(url));
    await assert.rejects(store.update({ id: topic.id, summary: `${"b".repeat(LIMITS.summary)} [Your PR](${url})` }), /characters or fewer/);
});
