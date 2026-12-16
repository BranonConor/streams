// Loopback HTTP server for one open Streams panel.
//
// The panel is read-only: it fetches persisted state and receives a fresh
// snapshot over Server-Sent Events after every successful write.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const uiDir = fileURLToPath(new URL("../ui/", import.meta.url));

const assets = new Map([
    ["/", "index.html"],
    ["/app.js", "app.js"],
    ["/styles.css", "styles.css"],
    ["/tokens.css", "tokens.css"],
    ["/lockup-light.svg", "lockup-horizontal-deepwater.svg"],
    ["/lockup-dark.svg", "lockup-horizontal-mist.svg"],
    ["/mark.svg", "mark-deepwater.svg"],
]);

const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
};

/**
 * @param {{ load: () => Promise<object>, subscribe?: (fn: (state: object) => void) => () => void, sample: boolean }} source
 */
export async function startViewServer(source) {
    const clients = new Set();

    const payload = async () => {
        try {
            return { ok: true, sample: source.sample, state: await source.load() };
        } catch (error) {
            return { ok: false, sample: source.sample, error: { code: error.code ?? "error", message: error.message } };
        }
    };

    const unsubscribe = source.subscribe?.((state) => {
        const data = `data: ${JSON.stringify({ ok: true, sample: source.sample, state })}\n\n`;
        for (const res of clients) res.write(data);
    });

    const server = createServer(async (req, res) => {
        const { pathname } = new URL(req.url ?? "/", "http://127.0.0.1");
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");

        if (req.method !== "GET") {
            res.writeHead(405).end();
            return;
        }

        if (pathname === "/state") {
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(JSON.stringify(await payload()));
            return;
        }

        if (pathname === "/events") {
            res.writeHead(200, {
                "Content-Type": "text/event-stream",
                "Cache-Control": "no-store",
                Connection: "keep-alive",
            });
            res.write(`data: ${JSON.stringify(await payload())}\n\n`);
            clients.add(res);
            const keepAlive = setInterval(() => res.write(": keep-alive\n\n"), 25_000);
            req.on("close", () => {
                clearInterval(keepAlive);
                clients.delete(res);
            });
            return;
        }

        const file = assets.get(pathname);
        if (!file) {
            res.writeHead(404).end();
            return;
        }
        try {
            const body = await readFile(join(uiDir, file));
            res.setHeader("Content-Type", types[extname(file)] ?? "application/octet-stream");
            res.end(body);
        } catch {
            res.writeHead(500).end();
        }
    });

    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();

    return {
        url: `http://127.0.0.1:${port}/`,
        async close() {
            unsubscribe?.();
            for (const res of clients) res.end();
            clients.clear();
            await new Promise((resolve) => server.close(() => resolve()));
        },
    };
}
