// Agents tend to skip panel updates on small, quick rounds. This watches each
// round (one user message and the agent's work on it) and, if the agent
// changed files or committed without touching a stream, reminds it once
// before it finishes. Reading and running commands never count as work, so a
// round that only looks at things is never interrupted.

const FILE_TOOLS = new Set(["edit", "create", "apply_patch", "write", "str_replace_editor"]);
const STREAM_TOOLS = new Set(["streams_update_topic", "streams_propose_topic", "streams_archive_topic"]);
const SHIPPING_COMMAND = /\bgit\b[^\n|;&]*\b(commit|push)\b/;

export const NUDGE_MESSAGE =
    "Streams check: you changed files or committed this round but didn't update a stream. " +
    "Update the stream this work belongs to with its status and a short note, then finish. " +
    'If this work doesn\'t belong on the panel, reply "no stream change" and finish.';

/** Whether a finished tool call counts as real work on the user's request. */
export function isWork(toolName, toolArgs) {
    if (FILE_TOOLS.has(toolName)) return true;
    if (toolName === "bash" || toolName === "shell") {
        const command = typeof toolArgs?.command === "string" ? toolArgs.command : "";
        return SHIPPING_COMMAND.test(command);
    }
    return false;
}

/**
 * Tracks rounds per session. `hasStreams(sessionId)` is asked only at the end
 * of a round that did work, so chats without streams cost nothing.
 */
export function createNudge({ hasStreams }) {
    const rounds = new Map(); // sessionId → { worked, updated, nudged }

    const round = (sessionId) => {
        let state = rounds.get(sessionId);
        if (!state) {
            state = { worked: false, updated: false, nudged: false };
            rounds.set(sessionId, state);
        }
        return state;
    };

    return {
        startRound(sessionId) {
            rounds.set(sessionId, { worked: false, updated: false, nudged: false });
        },
        toolUsed(sessionId, toolName, toolArgs) {
            const state = round(sessionId);
            if (STREAM_TOOLS.has(toolName)) state.updated = true;
            else if (isWork(toolName, toolArgs)) state.worked = true;
        },
        /** Returns a block decision when the agent should update a stream first. */
        async beforeStop(sessionId, { stopHookActive } = {}) {
            const state = round(sessionId);
            // Remind at most once per round so the agent can never get stuck.
            if (stopHookActive || state.nudged || !state.worked || state.updated) return undefined;
            if (!(await hasStreams(sessionId))) return undefined;
            state.nudged = true;
            return { decision: "block", reason: NUDGE_MESSAGE };
        },
    };
}
