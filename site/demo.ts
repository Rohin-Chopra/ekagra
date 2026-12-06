// Browser entry for the live demo: the real core + API router over an in-memory store,
// persisted to localStorage. Bundled by scripts/build-site.mjs and injected into the UI page.
import { ApiError, handleApi } from "../src/core/api.js";
import { ymd } from "../src/core/dates.js";
import { Ekagra } from "../src/core/ekagra.js";
import { MemoryStore } from "../src/core/memory-store.js";
import { BUCKETS, BUCKET_TITLES, type Bucket, type Task } from "../src/core/task.js";
import type { BucketFile } from "../src/core/types.js";

const KEY = "ekagra-demo-v1";

function day(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return ymd(d);
}

function seed(): Record<Bucket, BucketFile> {
  const t = (id: string, title: string, bucket: Bucket, extra: Partial<Task> = {}): Task => ({
    id, title, bucket, done: bucket === "done", created: day(-2), ...extra,
  });
  const tasks: Task[] = [
    t("q7m2xa", "Read the RFC draft and leave comments #deepwork", "inbox"),
    t("k2v9pd", "Renew passport", "inbox"),
    t("h4n8rt", "Book flights for March +trip", "inbox", { created: day(0) }),
    t("a1c5we", "Write the launch announcement +launch", "next", { due: day(3), today: day(0) }),
    t("b8x3lo", "Call @alex about the pricing page +launch #phone", "next", { today: day(0) }),
    t("c6z0fn", "Fix flaky test in CI #quick", "next"),
    t("d3s7gu", "Update the onboarding docs +launch", "next", { created: day(-20) }),
    t("e9j4ki", "Quote from @builder for the deck", "waiting", { created: day(-10) }),
    t("f2p6my", "Review notes from @sam", "waiting", { created: day(-3) }),
    t("g5t1qs", "Pay car rego", "scheduled", { due: day(-2) }),
    t("j0w8ve", "Dentist check-up #health", "scheduled", { due: day(9) }),
    t("l3r5bz", "Learn Kubernetes basics", "someday"),
    t("m6u2ch", "Build a reading list +side", "someday"),
    t("n9y4dk", "Set up ekagra", "done", { completed: day(0) }),
  ];
  return Object.fromEntries(
    BUCKETS.map((b) => [b, { header: [`# ${BUCKET_TITLES[b]}`], tasks: tasks.filter((x) => x.bucket === b) }]),
  ) as Record<Bucket, BucketFile>;
}

function loadSaved(): Record<Bucket, BucketFile> | undefined {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

const store = new MemoryStore(loadSaved() ?? seed(), (snap) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(snap));
  } catch {
    /* private mode / storage full: demo still works for this tab */
  }
});
const gtd = new Ekagra(store);

// Route the UI's /api calls to the in-browser core instead of a server.
const realFetch = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, location.href);
  if (!url.pathname.startsWith("/api/")) return realFetch(input, init);
  const method = (init?.method ?? "GET").toUpperCase();
  const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
  try {
    const r = await handleApi(gtd, method, url.pathname, body);
    return json(r.status, r.data);
  } catch (e) {
    return json(e instanceof ApiError ? e.status : 400, { error: (e as Error).message });
  }
};

function json(status: number, data: unknown): Response {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}

// No server to stream changes from: a stand-in EventSource that just reports "connected".
class DemoEvents {
  onopen: (() => void) | null = null;
  onmessage: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    setTimeout(() => this.onopen?.(), 0);
  }
  close() {}
}
(window as unknown as { EventSource: unknown }).EventSource = DemoEvents;

// This script runs in <head>, before the banner exists, so wire the button once the page is parsed.
document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("demo-reset")?.addEventListener("click", () => {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
    location.reload();
  });
});
