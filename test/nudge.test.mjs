import assert from "node:assert/strict";
import test from "node:test";

import { createNudge, isWork } from "../extension/src/nudge.mjs";

// `changed` is what the saved cards say: null (no streams), true or false.
const withStreams = (yes = true, changed = false) =>
    createNudge({ streamsChangedSince: async () => (yes ? changed : null) });

test("nudges once when a round changed files without updating a stream", async () => {
    const nudge = withStreams();
    nudge.startRound("s");
    nudge.toolUsed("s", "edit", { path: "/a" });
    const first = await nudge.beforeStop("s", {});
    assert.equal(first?.decision, "block");
    assert.equal(await nudge.beforeStop("s", {}), undefined);
    assert.equal(await nudge.beforeStop("s", { stopHookActive: true }), undefined);
});

test("stays quiet when the stream was updated, nothing changed, or there are no streams", async () => {
    const updated = withStreams();
    updated.startRound("s");
    updated.toolUsed("s", "create", {});
    updated.toolUsed("s", "streams_update_topic", {});
    assert.equal(await updated.beforeStop("s", {}), undefined);

    const readOnly = withStreams();
    readOnly.startRound("s");
    readOnly.toolUsed("s", "bash", { command: "git status && cat README.md" });
    readOnly.toolUsed("s", "view", {});
    assert.equal(await readOnly.beforeStop("s", {}), undefined);

    const empty = withStreams(false);
    empty.startRound("s");
    empty.toolUsed("s", "edit", {});
    assert.equal(await empty.beforeStop("s", {}), undefined);
});

test("a new user message starts a fresh round", async () => {
    const nudge = withStreams();
    nudge.startRound("s");
    nudge.toolUsed("s", "edit", {});
    await nudge.beforeStop("s", {});
    nudge.startRound("s");
    nudge.toolUsed("s", "bash", { command: "git commit -qm fix && git push" });
    assert.equal((await nudge.beforeStop("s", {}))?.decision, "block");
});

test("trusts the saved cards over what this process saw", async () => {
    // A card updated while the extension was reloading still counts.
    const savedUpdate = withStreams(true, true);
    savedUpdate.startRound("s");
    savedUpdate.toolUsed("s", "edit", {});
    assert.equal(await savedUpdate.beforeStop("s", {}), undefined);

    // A process that missed the round's start never interrupts it.
    const missedStart = withStreams();
    missedStart.toolUsed("s", "edit", {});
    assert.equal(await missedStart.beforeStop("s", {}), undefined);
});

test("only commits and pushes count as work in shell commands", () => {
    assert.equal(isWork("bash", { command: "cd /tmp/x && git commit -m 'a'" }), true);
    assert.equal(isWork("bash", { command: "git push -q origin main" }), true);
    assert.equal(isWork("bash", { command: "git log --oneline -3" }), false);
    assert.equal(isWork("bash", { command: "npm test" }), false);
});
