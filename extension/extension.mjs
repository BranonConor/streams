// Streams for GitHub Copilot.
//
// declarations.json holds the canvas and topic tool declarations. This entry
// point wires them to the domain store, the panel server and the update nudge.
// It is deliberately not named extension.json: that file would keep the
// process asleep until the panel opens, and the nudge's hooks need it running.

import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createCanvas, joinSession } from "@microsoft/copilot-sdk/extension";

import manifest from "./declarations.json" with { type: "json" };
import { preferencesStore, storeFor } from "./src/host.mjs";
import { safeUrl } from "./src/links.mjs";
import { createNudge } from "./src/nudge.mjs";
import { startViewServer } from "./src/server.mjs";

const preferences = preferencesStore();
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
            : "Saved. No Streams panel is open; the person will see this when they open it. Don't open it for them.";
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
    // New streams are only proposals; the person approves them on the panel.
    // Echoing the other streams helps the agent notice when it should have
    // continued one of them instead.
    streams_propose_topic: tool(async (store, args) => {
        const result = await store.propose(args);
        const others = (await store.list())
            .filter((topic) => topic.id !== result.topic.id)
            .map(({ id, title, status, proposed }) => ({ id, title, status, ...(proposed ? { proposed } : {}) }));
        return {
            ...result,
            awaitingApproval: true,
            ...(others.length ? { otherStreams: others } : {}),
            reminder:
                "Proposed, not yet approved. Tell the person it's waiting on the Streams panel. " +
                "Check streams_list_topics later to see whether they approved or declined it. " +
                "If this work continues one of the other streams, update that stream instead.",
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

// Things the person can do from the panel. Agents have no tool for these,
// so only a human can approve a proposal or delete a stream.
const panelActions = {
    approve: (store, input) => store.approve(input),
    decline: (store, input) => store.decline(input),
    rename: (store, input) => store.update({ id: input.id, title: input.title, note: "Renamed by you" }),
    archive: (store, input) => store.archive(input),
    restore: (store, input) => store.restore(input),
    delete: (store, input) => store.remove(input),
    seed: (store) => requestSeed(store),
    open_link: (_store, input) => openLink(input?.url),
};

// The panel runs in a sandboxed frame that may not be allowed to open new
// windows, so links open in the person's default browser from here instead.
function openLink(value) {
    const url = safeUrl(value);
    if (!url) throw Object.assign(new Error("Only http and https links can be opened."), { code: "invalid_input" });
    const command = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open";
    spawn(command, [url], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
    return { opened: true };
}

// The panel can't talk to the agent, but this process can. Seeding asks the
// agent to read the conversation once and propose its ongoing streams. Only an
// empty panel can ask, and a short cooldown stops double clicks sending twice.
const SEED_COOLDOWN_MS = 2 * 60 * 1000;
let lastSeedAt = 0;
async function requestSeed(store) {
    const { topics } = await store.state();
    if (topics.length) {
        throw Object.assign(new Error("This panel already has streams."), { code: "already_seeded" });
    }
    if (Date.now() - lastSeedAt < SEED_COOLDOWN_MS) return { requested: true, pending: true };
    lastSeedAt = Date.now();
    await session.send({
        prompt:
            "Seed the Streams panel from this conversation using the streams-seed skill. " +
            "(Sent by the Seed button on the Streams panel.)",
    });
    return { requested: true };
}

function sessionSource(ctxSession, sessionId) {
    const store = storeFor(ctxSession, sessionId);
    return {
        sample: false,
        // seedRequestedAt lets a reloaded panel keep showing the seeding loader.
        load: async () => ({ ...(await store.state()), seedRequestedAt: lastSeedAt || undefined }),
        subscribe: (fn) => store.subscribe(fn),
        act: async (action, input) => {
            const run = Object.hasOwn(panelActions, action) ? panelActions[action] : undefined;
            if (!run) throw Object.assign(new Error(`Unknown action "${action}".`), { code: "unknown_action" });
            return run(store, input);
        },
    };
}

const [declaration] = manifest.canvases;

const nudge = createNudge({
    streamsChangedSince: async (sessionId, since) => {
        const topics = await storeFor(session, sessionId).list();
        if (topics.length === 0) return null;
        return topics.some((topic) => Date.parse(topic.updatedAt) >= since);
    },
});
const hookSession = (input) => input?.sessionId ?? session?.sessionId;

session = await joinSession({
    hooks: {
        handlers: {
            onUserPromptSubmitted: async (input) => {
                nudge.startRound(hookSession(input));
            },
            onPostToolUse: async (input) => {
                nudge.toolUsed(hookSession(input), input.toolName, input.toolArgs);
            },
            // A failed nudge must never get in the way of the agent finishing.
            onAgentStop: async (input) => {
                try {
                    return await nudge.beforeStop(hookSession(input), input);
                } catch {
                    return undefined;
                }
            },
        },
    },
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
                    const view = await startViewServer({ ...source, preferences });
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
