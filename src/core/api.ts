import type { Ekagra } from "./ekagra.js";
import { BUCKETS, type Bucket, isBucket } from "./task.js";

/**
 * The web UI's JSON API as a pure function: the local server and the in-browser demo
 * both call this, so the demo behaves exactly like the real thing.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const DONE_SHOWN = 50;

export async function handleApi(
  gtd: Ekagra,
  method: string,
  path: string,
  body: Record<string, unknown> = {},
): Promise<{ status: number; data: unknown }> {
  const ok = (data: unknown, status = 200) => ({ status, data });

  if (method === "GET" && path === "/api/state") return ok(await state(gtd));
  if (method === "GET" && path === "/api/review") return ok(await gtd.review());
  if (method === "POST" && path === "/api/tasks") {
    return ok(await gtd.add({ title: str(body.title), bucket: list(body.list), due: optStr(body.due) }), 201);
  }

  const t = /^\/api\/tasks\/([a-z0-9]+)(\/move|\/done|\/today)?$/.exec(path);
  if (t) {
    const [, id, action] = t;
    if (method === "POST" && action === "/move") {
      const to = list(body.list);
      if (!to) throw new Error("list is required");
      return ok(await gtd.move(id, to));
    }
    if (method === "POST" && action === "/done") return ok(await gtd.complete(id));
    if (method === "POST" && action === "/today") return ok(await gtd.pickToday([id]));
    if (method === "DELETE" && action === "/today") return ok({ unpicked: await gtd.unpickToday([id]) });
    if (method === "PATCH" && !action) {
      return ok(await gtd.edit(id, { title: optStr(body.title), due: body.due === null ? null : optStr(body.due) }));
    }
    if (method === "DELETE" && !action) return ok(await gtd.remove(id));
  }
  throw new ApiError(404, "Not found");
}

async function state(gtd: Ekagra) {
  const all = await gtd.list({ includeDone: true });
  const today = await gtd.today();
  const lists = Object.fromEntries(BUCKETS.map((b) => [b, all.filter((t) => t.bucket === b)])) as Record<Bucket, typeof all>;
  lists.done = lists.done.sort((a, b) => (b.completed ?? "").localeCompare(a.completed ?? "")).slice(0, DONE_SHOWN);
  const counts = Object.fromEntries(BUCKETS.map((b) => [b, all.filter((t) => t.bucket === b).length]));
  // dir is shown on the welcome screen so you know where your files are (null for the in-browser demo).
  return { date: today.date, dir: gtd.store.dir === "memory" ? null : gtd.store.dir, today, lists, counts };
}

function str(v: unknown): string {
  if (typeof v !== "string") throw new Error("Expected text");
  return v;
}
function optStr(v: unknown): string | undefined {
  return v === undefined || v === "" ? undefined : str(v);
}
function list(v: unknown): Bucket | undefined {
  if (v === undefined || v === "") return undefined;
  if (typeof v !== "string" || !isBucket(v)) throw new Error(`Unknown list. Use one of: ${BUCKETS.join(", ")}`);
  return v;
}
