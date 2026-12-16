// Copilot host adapter: maps the domain store onto this session's storage.

import { homedir } from "node:os";
import { join } from "node:path";

import { createTopicStore } from "./store.mjs";

const stores = new Map();

const copilotHome = () => process.env.COPILOT_HOME || join(homedir(), ".copilot");

// Session ids become directory names, so only allow plain identifiers.
function safeSegment(sessionId) {
    if (typeof sessionId !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(sessionId)) {
        throw new Error(`Unexpected session id: ${sessionId}`);
    }
    return sessionId;
}

/**
 * Topics live beside the session's own artifacts when the host gives us its
 * workspace, so they are cleaned up with the conversation. Otherwise they go
 * under the extension's per-user artifacts folder, still keyed by session.
 */
export function topicFilePath(sessionId, workspacePath) {
    if (workspacePath) return join(workspacePath, "streams", "topics.json");
    return join(copilotHome(), "extensions", "streams", "artifacts", "sessions", safeSegment(sessionId), "topics.json");
}

export function storeFor(session, sessionId = session?.sessionId) {
    const id = safeSegment(sessionId);
    // Only trust workspacePath when it belongs to the session we were asked about.
    const workspacePath = session?.sessionId === id ? session.workspacePath : undefined;
    const filePath = topicFilePath(id, workspacePath);
    const key = `${id}:${filePath}`;
    let store = stores.get(key);
    if (!store) {
        store = createTopicStore({ filePath, sessionId: id });
        stores.set(key, store);
    }
    return store;
}
