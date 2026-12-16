// Loopback HTTP server for one open Streams panel.
//
// The panel fetches persisted state and receives a fresh snapshot over
// Server-Sent Events after every successful write. It can also send the
// person's own actions (approve, rename, archive, ...) back as POSTs.

import { randomBytes } from "node:crypto";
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
    ["/currents.js", "currents.js"],
    ["/fonts/Manrope.ttf", "fonts/Manrope.ttf"],
]);

const MAX_BODY = 16 * 1024;

function readJson(req) {
    return new Promise((resolve, reject) => {
        let size = 0;
        const chunks = [];
        req.on("data", (chunk) => {
            size += chunk.length;
            if (size > MAX_BODY) {
                reject(Object.assign(new Error("Request too large."), { code: "too_large" }));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on("end", () => {
            try {
                resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
            } catch {
                reject(Object.assign(new Error("Body is not valid JSON."), { code: "invalid_input" }));
            }
        });
        req.on("error", reject);
    });
}

const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".ttf": "font/ttf",
};

/**
 * @param {{
 *   load: () => Promise<object>,
 *   subscribe?: (fn: (state: object) => void) => () => void,
 *   act?: (action: string, input: object) => Promise<object>,
 *   preferences?: { get: () => Promise<object>, set: (patch: object) => Promise<object> },
 *   sample: boolean,
 * }} source
 */
export async function startViewServer(source) {
    const clients = new Set();
    // Any local web page can send requests to a loopback port. Writes must come
    // from this panel's own page: same origin, plus a secret only it was given.
    const token = randomBytes(24).toString("hex");
    let origin;

    const payload = async () => {
        try {
            return { ok: true, sample: source.sample, readOnly: !source.act, state: await source.load() };
        } catch (error) {
            return { ok: false, sample: source.sample, error: { code: error.code ?? "error", message: error.message } };
        }
    };

    const unsubscribe = source.subscribe?.((state) => {
        const data = `data: ${JSON.stringify({ ok: true, sample: source.sample, readOnly: !source.act, state })}\n\n`;
        for (const res of clients) res.write(data);
    });

    const server = createServer(async (req, res) => {
        const { pathname } = new URL(req.url ?? "/", "http://127.0.0.1");
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");

        if (req.method === "POST") {
            await handlePost(req, res, pathname);
            return;
        }

        if (req.method !== "GET") {
            res.writeHead(405).end();
            return;
        }

        if (pathname === "/preferences") {
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(JSON.stringify(source.preferences ? await source.preferences.get() : {}));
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
            let body = await readFile(join(uiDir, file));
            if (file === "index.html") {
                const theme = (await source.preferences?.get())?.theme ?? "system";
                body = body.toString("utf8").replace("__STREAMS_TOKEN__", token).replace("__STREAMS_THEME__", theme);
            }
            res.setHeader("Content-Type", types[extname(file)] ?? "application/octet-stream");
            res.end(body);
        } catch {
            res.writeHead(500).end();
        }
    });

    async function handlePost(req, res, pathname) {
        const send = (status, body) => {
            res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
            res.end(JSON.stringify(body));
        };
        // A JSON content type also forces a browser preflight for cross-origin
        // pages, which this server never approves.
        const trusted =
            req.headers.origin === origin &&
            req.headers["x-streams-token"] === token &&
            (req.headers["content-type"] ?? "").startsWith("application/json");
        if (!trusted) {
            send(403, { ok: false, error: { code: "forbidden", message: "Request not from this Streams panel." } });
            return;
        }
        try {
            const body = await readJson(req);
            if (pathname === "/preferences" && source.preferences) {
                send(200, { ok: true, preferences: await source.preferences.set(body) });
                return;
            }
            if (pathname === "/actions" && source.act) {
                const { action, ...input } = body;
                send(200, { ok: true, result: await source.act(String(action ?? ""), input) });
                return;
            }
            send(404, { ok: false, error: { code: "not_found", message: "Not available in this panel." } });
        } catch (error) {
            send(400, { ok: false, error: { code: error.code ?? "error", message: error.message } });
        }
    }

    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    origin = `http://127.0.0.1:${port}`;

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
