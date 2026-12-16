// Streams for GitHub Copilot.
//
// extension.json declares the canvas and topic tools so the app can list them
// without starting this process. This entry point only wires those
// declarations to the domain store and the panel server.

import { readFile } from "node:fs/promises";
import { createCanvas, joinSession } from "@microsoft/copilot-sdk/extension";

import manifest from "./extension.json" with { type: "json" };
import { storeFor } from "./src/host.mjs";
import { startViewServer } from "./src/server.mjs";

const panels = new Map(); // instanceId → { sessionId, sample, view }
let session;

const openPanelsFor = (sessionId) =>
    [...panels.values()].filter((panel) => panel.sessionId === sessionId && !panel.sample).length;

const success = (sessionId, body) => {
    const note =
        body.changed === false
            ? "No change; nothing was saved."
            : body.changed === undefined
              ? undefined
              : openPanelsFor(sessionId) > 0
            ? "Saved. The open Streams panel now shows this state."
            : 'Saved. No Streams panel is open; open_canvas with canvasId "streams" to show it.';
    return JSON.stringify({ ...body, note });
};

// Errors go back as structured failures so the orchestrator can see the
// reason and recover, instead of the generic "Tool execution failed".
const failure = (error) => ({
    resultType: "failure",
    textResultForLlm: JSON.stringify({
        error: error.code ?? "error",
        message: error.message,
        ...(error.details ?? {}),
        note: "The Streams display was not updated.",
    }),
});

function tool(run) {
    return async (args, invocation) => {
        try {
            const store = storeFor(session, invocation.sessionId);
            return success(invocation.sessionId, await run(store, args ?? {}));
        } catch (error) {
            return failure(error);
        }
    };
}

const toolHandlers = {
    streams_list_topics: tool(async (store, { includeArchived }) => ({
        topics: await store.list({ includeArchived: includeArchived === true }),
    })),
    // Echo the other active streams so the agent notices when it should
    // have continued one of them instead.
    streams_create_topic: tool(async (store, args) => {
        const result = await store.create(args);
        const others = (await store.list())
            .filter((topic) => topic.id !== result.topic.id)
            .map(({ id, title, status }) => ({ id, title, status }));
        if (others.length === 0) return result;
        return {
            ...result,
            otherStreams: others,
            reminder:
                "If this work continues one of these streams, archive the new topic and update that stream instead.",
        };
    }),
    streams_update_topic: tool((store, args) => store.update(args)),
    streams_archive_topic: tool((store, args) => store.archive(args)),
};

async function sampleSource() {
    const raw = await readFile(new URL("./fixtures/example-topics.json", import.meta.url), "utf8");
    const state = JSON.parse(raw);
    return { sample: true, load: async () => state };
}

function sessionSource(ctxSession, sessionId) {
    const store = storeFor(ctxSession, sessionId);
    return { sample: false, load: () => store.state(), subscribe: (fn) => store.subscribe(fn) };
}

const [declaration] = manifest.canvases;

session = await joinSession({
    tools: {
        definitions: manifest.tools.map((definition) => ({
            ...definition,
            handler: toolHandlers[definition.name],
        })),
    },
    canvases: {
        definitions: [
            createCanvas({
                ...declaration,
                // Idempotent: a reopen or provider reconnect reuses the panel's
                // server, and state always comes from disk, never instanceId.
                open: async (ctx) => {
                    const sample = ctx.input?.sample === true;
                    const existing = panels.get(ctx.instanceId);
                    if (existing && existing.sample === sample && existing.sessionId === ctx.sessionId) {
                        return { title: "Streams", url: existing.view.url };
                    }
                    if (existing) {
                        panels.delete(ctx.instanceId);
                        await existing.view.close();
                    }
                    const source = sample ? await sampleSource() : sessionSource(ctx.session, ctx.sessionId);
                    const view = await startViewServer(source);
                    panels.set(ctx.instanceId, { sessionId: ctx.sessionId, sample, view });
                    return { title: "Streams", url: view.url, ...(sample ? { status: "Sample data" } : {}) };
                },
                onClose: async (ctx) => {
                    const panel = panels.get(ctx.instanceId);
                    if (panel) {
                        panels.delete(ctx.instanceId);
                        await panel.view.close();
                    }
                },
            }),
        ],
    },
});
