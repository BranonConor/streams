// Loopback HTTP server for one open Streams panel.
//
// The panel is read-only: it fetches persisted state and receives a fresh
// snapshot over Server-Sent Events after every successful write.

import { randomUUID } from "node:crypto";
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
    const prefix = `/${randomUUID()}`;
    let host;
    let revision = 0;

    const payload = async () => {
        try {
            return { ok: true, sample: source.sample, state: await source.load() };
        } catch (error) {
            return { ok: false, sample: source.sample, error: { code: error.code ?? "error", message: error.message } };
        }
    };

    const frame = (data) => `data: ${JSON.stringify(data)}\n\n`;

    const server = createServer(async (req, res) => {
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Referrer-Policy", "no-referrer");

        if (req.headers.host !== host || !req.url?.startsWith(`${prefix}/`)) {
            res.writeHead(404).end();
            return;
        }
        const pathname = req.url.slice(prefix.length).split("?", 1)[0];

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
            clients.add(res);
            const keepAlive = setInterval(() => res.write(": keep-alive\n\n"), 25_000);
            res.on("close", () => {
                clearInterval(keepAlive);
                clients.delete(res);
            });
            const startRevision = revision;
            const initial = await payload();
            // A committed update may already have sent a newer snapshot.
            if (!res.destroyed && revision === startRevision) res.write(frame(initial));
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

    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => {
            server.off("error", reject);
            resolve();
        });
    });
    const { port } = server.address();
    host = `127.0.0.1:${port}`;
    const unsubscribe = source.subscribe?.((state) => {
        revision += 1;
        const data = frame({ ok: true, sample: source.sample, state });
        for (const res of clients) res.write(data);
    });

    return {
        url: `http://${host}${prefix}/`,
        async close() {
            unsubscribe?.();
            for (const res of clients) res.end();
            clients.clear();
            await new Promise((resolve) => server.close(() => resolve()));
        },
    };
}
