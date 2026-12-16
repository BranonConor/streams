import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { storeFor } from "../.github/extensions/streams-v1/src/host.mjs";
import { startViewServer } from "../.github/extensions/streams-v1/src/server.mjs";

const fixture = JSON.parse(await readFile(
    new URL("../.github/extensions/streams-v1/fixtures/example-topics.json", import.meta.url),
    "utf8",
));

test("serves the labelled fixture only at the per-panel URL", async () => {
    const view = await startViewServer({ sample: true, load: async () => fixture });
    try {
        assert.equal(new URL(view.url).hostname, "127.0.0.1");
        const page = await fetch(view.url);
        assert.match(await page.text(), /Sample data\. Not live activity\./);
        assert.match((await fetch(new URL("app.js", view.url))).headers.get("content-type"), /^text\/javascript/);
        assert.equal((await fetch(new URL("/state", view.url))).status, 404);
        assert.equal((await fetch(new URL("state", view.url), { method: "POST" })).status, 405);
        assert.deepEqual(await (await fetch(new URL("state", view.url))).json(), {
            ok: true, sample: true, state: fixture,
        });
    } finally {
        await view.close();
    }
});

test("live renderer sends persisted updates without mixing sessions", { timeout: 5000 }, async () => {
    const workspace = await mkdtemp(join(tmpdir(), "streams-renderer-"));
    const root = storeFor({ sessionId: "test-root", workspacePath: join(workspace, "root") });
    const child = storeFor({ sessionId: "test-child", workspacePath: join(workspace, "child") });
    const view = await startViewServer({ sample: false, load: () => root.state(), subscribe: root.subscribe });
    const controller = new AbortController();
    const stop = setTimeout(() => controller.abort(), 3000);
    try {
        const response = await fetch(new URL("events", view.url), { signal: controller.signal });
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        async function nextFrame() {
            while (!buffer.includes("\n\n")) {
                const { value, done } = await reader.read();
                assert.equal(done, false);
                buffer += value;
            }
            const end = buffer.indexOf("\n\n");
            const data = JSON.parse(buffer.slice("data: ".length, end));
            buffer = buffer.slice(end + 2);
            return data;
        }
        assert.deepEqual((await nextFrame()).state.topics, []);
        const { title, summary, status } = fixture.topics[0];
        const { topic } = await root.create({ title, summary, status });
        const frame = await nextFrame();
        assert.equal(frame.sample, false);
        assert.deepEqual(frame.state, JSON.parse(await readFile(root.filePath, "utf8")));
        assert.deepEqual(frame.state.topics, [topic]);
        assert.deepEqual(await child.list(), []);
        assert.throws(
            () => storeFor({ sessionId: "test-child", workspacePath: join(workspace, "child") }, "test-root"),
            { code: "session_storage_unavailable" },
        );
    } finally {
        clearTimeout(stop);
        controller.abort();
        await view.close();
        await rm(workspace, { force: true, recursive: true });
    }
});
