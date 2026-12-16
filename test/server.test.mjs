import assert from "node:assert/strict";
import { test } from "node:test";

import { startViewServer } from "../extension/src/server.mjs";

async function panel() {
    const calls = [];
    const view = await startViewServer({
        sample: false,
        load: async () => ({ schemaVersion: 1, orchestratorSessionId: "s", topics: [] }),
        act: async (action, input) => {
            calls.push([action, input]);
            return { changed: true };
        },
        preferences: { get: async () => ({ theme: "dark", currents: true }), set: async (patch) => patch },
    });
    const html = await (await fetch(view.url)).text();
    const token = html.match(/name="streams-token" content="([0-9a-f]+)"/)[1];
    const origin = view.url.replace(/\/$/, "");
    return { view, calls, token, origin, html };
}

const send = (url, headers, body = { action: "approve", id: "a" }) =>
    fetch(new URL("/actions", url), { method: "POST", headers, body: JSON.stringify(body) });

test("the panel page carries its token and saved theme", async () => {
    const { view, html } = await panel();
    assert.match(html, /data-theme-pref="dark"/);
    assert.doesNotMatch(html, /__STREAMS_/);
    await view.close();
});

test("writes are refused unless they come from the panel's own page", async () => {
    const { view, calls, token, origin } = await panel();
    const json = { "Content-Type": "application/json" };

    assert.equal((await send(view.url, { ...json, Origin: origin })).status, 403);
    assert.equal((await send(view.url, { ...json, Origin: "http://evil.example", "X-Streams-Token": token })).status, 403);
    assert.equal((await send(view.url, { "Content-Type": "text/plain", Origin: origin, "X-Streams-Token": token })).status, 403);
    assert.deepEqual(calls, []);

    const ok = await send(view.url, { ...json, Origin: origin, "X-Streams-Token": token });
    assert.equal(ok.status, 200);
    assert.deepEqual(calls, [["approve", { id: "a" }]]);
    await view.close();
});

test("a read-only panel has no actions", async () => {
    const view = await startViewServer({ sample: true, load: async () => ({ topics: [] }) });
    const html = await (await fetch(view.url)).text();
    const token = html.match(/content="([0-9a-f]+)"/)[1];
    const state = await (await fetch(new URL("/state", view.url))).json();
    assert.equal(state.readOnly, true);
    const res = await send(view.url, {
        "Content-Type": "application/json",
        Origin: view.url.replace(/\/$/, ""),
        "X-Streams-Token": token,
    });
    assert.equal(res.status, 404);
    await view.close();
});
