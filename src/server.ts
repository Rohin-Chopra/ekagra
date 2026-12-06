import http from "node:http";
import { type FSWatcher, watch } from "node:fs";
import type { AddressInfo } from "node:net";
import { ApiError, handleApi } from "./core/api.js";
import type { Ekagra } from "./core/ekagra.js";
import { PAGE } from "./ui/page.js";

const MAX_BODY = 64 * 1024;

export interface UiServer {
  url: string;
  close(): Promise<void>;
}

/**
 * Local web UI. Binds to 127.0.0.1 only, checks Host (blocks DNS rebinding) and Origin
 * (blocks other sites posting to it), and only accepts JSON bodies.
 */
export async function startServer(
  gtd: Ekagra,
  opts: { port?: number; /** Extra Host names to accept, e.g. a Tailscale name. Never use this to go public. */ allowHosts?: string[] } = {},
): Promise<UiServer> {
  const clients = new Set<http.ServerResponse>();
  let allowedHosts = new Set<string>();

  const server = http.createServer(async (req, res) => {
    try {
      if (!allowedHosts.has(req.headers.host ?? "")) throw new ApiError(403, "Bad host");
      const { pathname } = new URL(req.url ?? "/", `http://${req.headers.host}`);
      const method = req.method ?? "GET";
      if (method !== "GET") {
        const origin = req.headers.origin;
        if (origin && !allowedHosts.has(origin.replace(/^https?:\/\//, ""))) throw new ApiError(403, "Bad origin");
      }

      if (method === "GET" && pathname === "/") {
        res.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "content-security-policy": "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:; img-src 'self' data:",
          "cache-control": "no-store",
        });
        return res.end(PAGE);
      }
      if (method === "GET" && pathname === "/api/events") {
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
        res.write("retry: 2000\n\n");
        clients.add(res);
        req.on("close", () => clients.delete(res));
        return;
      }

      const body = method === "GET" ? undefined : await readJson(req);
      const r = await handleApi(gtd, method, pathname, body);
      send(res, r.status, r.data);
    } catch (e) {
      send(res, e instanceof ApiError ? e.status : 400, { error: (e as Error).message });
    }
  });

  // Push a ping whenever the files change — including edits from the CLI, an agent or your editor.
  let timer: NodeJS.Timeout | undefined;
  let watcher: FSWatcher | undefined;
  try {
    await gtd.store.init();
    watcher = watch(gtd.store.dir, (_e, file) => {
      if (!file || !String(file).endsWith(".md")) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        for (const c of clients) c.write("data: changed\n\n");
      }, 120);
    });
  } catch {
    // Watching is a nicety; the UI still refreshes on focus.
  }

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(opts.port ?? 4321, "127.0.0.1", resolve);
  });
  const port = (server.address() as AddressInfo).port;
  allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`, ...(opts.allowHosts ?? []).map((h) => h.trim().toLowerCase())]);

  return {
    url: `http://127.0.0.1:${port}`,
    close: async () => {
      watcher?.close();
      clearTimeout(timer);
      for (const c of clients) c.end();
      await new Promise<void>((r) => server.close(() => r()));
    },
  };
}

function send(res: http.ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(data));
}

async function readJson(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) {
    throw new ApiError(415, "Send JSON");
  }
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new ApiError(413, "Too large");
    chunks.push(c as Buffer);
  }
  const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Body must be an object");
  return parsed as Record<string, unknown>;
}
