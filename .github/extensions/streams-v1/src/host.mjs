// Copilot host adapter: maps the domain store onto this session's storage.

import { isAbsolute, join } from "node:path";

import { createTopicStore } from "./store.mjs";

const stores = new Map();

export function storeFor(session, sessionId = session?.sessionId) {
    const workspacePath = session?.workspacePath;
    if (!sessionId || session?.sessionId !== sessionId || typeof workspacePath !== "string" || !isAbsolute(workspacePath)) {
        throw Object.assign(new Error("Streams V1 needs a persistent workspace for this Copilot session."), {
            code: "session_storage_unavailable",
        });
    }
    const filePath = join(workspacePath, "files", "streams-v1", "topics.json");
    const key = JSON.stringify([sessionId, filePath]);
    let store = stores.get(key);
    if (!store) {
        store = createTopicStore({ filePath, sessionId });
        stores.set(key, store);
    }
    return store;
}
