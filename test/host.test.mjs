import assert from "node:assert/strict";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { topicFilePath } from "../extension/src/host.mjs";

test("finds the session's own folder even before the workspace is known", async () => {
    const home = await mkdtemp(join(tmpdir(), "streams-home-"));
    process.env.COPILOT_HOME = home;
    await mkdir(join(home, "session-state", "abc"), { recursive: true });
    const workspace = join(home, "session-state", "abc");
    assert.equal(topicFilePath("abc"), topicFilePath("abc", workspace));
});
