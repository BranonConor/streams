// Copilot host adapter: maps the domain store onto this session's storage.

import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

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
    // The panel can reopen before the session finishes connecting, when the
    // workspace isn't known yet. Find the session's folder by id so the panel
    // and the agent always share one file.
    const sessionFolder = join(copilotHome(), "session-state", safeSegment(sessionId));
    if (existsSync(sessionFolder)) return join(sessionFolder, "streams", "topics.json");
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

const THEMES = ["system", "light", "dark"];
const DEFAULT_PREFERENCES = { theme: "system", currents: true };

/**
 * Panel look-and-feel preferences, shared by every session for this user.
 * Each panel opens on a new port, which would reset browser storage, so
 * they're kept on disk instead.
 */
export function preferencesStore() {
    const filePath = join(copilotHome(), "extensions", "streams", "artifacts", "preferences.json");
    let cached;

    return {
        async get() {
            if (cached) return { ...cached };
            try {
                const saved = JSON.parse(await readFile(filePath, "utf8"));
                cached = { ...DEFAULT_PREFERENCES, ...clean(saved) };
            } catch {
                cached = { ...DEFAULT_PREFERENCES };
            }
            return { ...cached };
        },
        async set(patch) {
            const next = { ...(await this.get()), ...clean(patch) };
            await mkdir(dirname(filePath), { recursive: true });
            const temp = `${filePath}.${process.pid}.tmp`;
            await writeFile(temp, `${JSON.stringify(next, null, 2)}\n`, "utf8");
            await rename(temp, filePath);
            cached = next;
            return { ...next };
        },
    };
}

function clean(input) {
    const out = {};
    if (input && THEMES.includes(input.theme)) out.theme = input.theme;
    if (input && typeof input.currents === "boolean") out.currents = input.currents;
    return out;
}
