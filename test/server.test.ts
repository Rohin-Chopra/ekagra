import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Ekagra, Store } from "../src/index.js";
import { startServer, type UiServer } from "../src/server.js";

let srv: UiServer;
beforeEach(async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "gtd-ui-"));
  srv = await startServer(new Ekagra(new Store(dir)), { port: 0 });
});
afterEach(() => srv.close());

const j = (method: string, p: string, body?: unknown, headers: Record<string, string> = {}) => {
  if (method !== "GET" && body === undefined) body = {};
  return fetch(srv.url + p, {
    method,
    headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
};

describe("ui server", () => {
  it("serves the page and the full task lifecycle over the API", async () => {
    expect((await (await fetch(srv.url)).text())).toContain("<title>ekagra</title>");
    const t = await (await j("POST", "/api/tasks", { title: "Ship UI", list: "next", due: "tomorrow" })).json();
    expect(t.bucket).toBe("next");
    expect((await j("POST", `/api/tasks/${t.id}/today`)).status).toBe(200);
    let s = await (await j("GET", "/api/state")).json();
    expect(s.today.picked[0].id).toBe(t.id);
    expect((await (await j("PATCH", `/api/tasks/${t.id}`, { title: "Ship the UI", due: null })).json()).due).toBeUndefined();
    expect((await j("POST", `/api/tasks/${t.id}/done`)).status).toBe(200);
    s = await (await j("GET", "/api/state")).json();
    expect(s.lists.done[0].title).toBe("Ship the UI");
    expect((await j("DELETE", `/api/tasks/${t.id}`)).status).toBe(200);
    expect((await j("GET", "/api/review")).status).toBe(200);
  });

  it("rejects bad input, foreign origins, non-JSON bodies and DNS-rebinding hosts", async () => {
    expect((await j("POST", "/api/tasks", { title: "" })).status).toBe(400);
    expect((await j("POST", "/api/tasks", { title: "x", list: "nope" })).status).toBe(400);
    expect((await j("POST", "/api/tasks", { title: "x" }, { origin: "https://evil.example" })).status).toBe(403);
    const form = await fetch(srv.url + "/api/tasks", { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" });
    expect(form.status).toBe(415);
    const http = await import("node:http");
    const status = await new Promise<number>((resolve) => {
      const u = new URL(srv.url);
      http.get({ host: u.hostname, port: u.port, path: "/api/state", headers: { host: "evil.example" } }, (r) => resolve(r.statusCode!));
    });
    expect(status).toBe(403);
    expect((await j("GET", "/api/nope")).status).toBe(404);
  });
});

describe("allow-host", () => {
  it("accepts an explicitly allowed proxy host (Tailscale/Cloudflare) and nothing else", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "gtd-ui-"));
    const s2 = await startServer(new Ekagra(new Store(dir)), { port: 0, allowHosts: ["mymac.tail1234.ts.net"] });
    const http = await import("node:http");
    const get = (host: string) => new Promise<number>((resolve) => {
      const u = new URL(s2.url);
      http.get({ host: u.hostname, port: u.port, path: "/api/state", headers: { host } }, (r) => resolve(r.statusCode!));
    });
    expect(await get("mymac.tail1234.ts.net")).toBe(200);
    expect(await get("evil.example")).toBe(403);
    await s2.close();
  });
});
