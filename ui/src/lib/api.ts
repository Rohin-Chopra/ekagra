// Client for the local JSON API (src/core/api.ts). The hosted demo answers the same
// routes in the browser, so nothing here knows whether it's talking to a server.

export const LISTS = ["inbox", "next", "waiting", "scheduled", "someday", "done"] as const;
export type List = (typeof LISTS)[number];
export type View = List | "review";

export interface Task {
  id: string;
  title: string;
  done: boolean;
  bucket: List;
  due?: string;
  today?: string;
  created?: string;
  completed?: string;
  ageDays?: number;
  overdue: boolean;
}

export interface State {
  date: string;
  dir: string | null;
  today: { date: string; picked: Task[]; due: Task[]; limit: number };
  lists: Record<List, Task[]>;
  counts: Record<List, number>;
}

export interface Review {
  inbox: Task[];
  waiting: Task[];
  overdue: Task[];
  dueThisWeek: Task[];
  staleNext: Task[];
  someday: Task[];
}

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  if (method !== "GET" && body === undefined) body = {};
  const r = await fetch(path, {
    method,
    headers: body !== undefined ? { "content-type": "application/json" } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((d as { error?: string }).error || r.statusText);
  return d as T;
}

export const tasks = {
  add: (title: string, list: List, due?: string) => api<Task>("POST", "/api/tasks", { title, list, due: due || undefined }),
  move: (id: string, list: List) => api("POST", `/api/tasks/${id}/move`, { list }),
  complete: (id: string) => api("POST", `/api/tasks/${id}/done`),
  pick: (id: string) => api<{ warning?: string }>("POST", `/api/tasks/${id}/today`),
  unpick: (id: string) => api("DELETE", `/api/tasks/${id}/today`),
  edit: (id: string, patch: { title?: string; due?: string | null }) => api("PATCH", `/api/tasks/${id}`, patch),
  remove: (id: string) => api("DELETE", `/api/tasks/${id}`),
};

// ---------- copy ----------

export const NAMES: Record<View, string> = {
  inbox: "Inbox",
  next: "To do",
  waiting: "Waiting on others",
  scheduled: "Scheduled",
  someday: "Someday",
  done: "Done",
  review: "Weekly review",
};

export const SHORT: Record<List, string> = {
  inbox: "Inbox",
  next: "To do",
  waiting: "Waiting",
  scheduled: "Scheduled",
  someday: "Someday",
  done: "Done",
};

export const DESC: Record<View, string> = {
  inbox: "New tasks land here first. Don't overthink adding them. Later, use the menu on each task to move it to the right list.",
  next: "Things you can start now. This is your real to-do list.",
  waiting: "The ball is in someone else's court, like a reply or a quote. You'll see how long you've been waiting.",
  scheduled: "Can't or shouldn't start until a set date. Give it a due date and it shows up in Today when it's due.",
  someday: "Ideas and maybes you're not committing to yet. Check them in the weekly review.",
  done: "What you've finished. Click the circle to bring a task back.",
  review: "Once a week, about 10 minutes. Go top to bottom and tidy each section so your lists stay trustworthy.",
};

export const EMPTY: Record<List, string> = {
  inbox: "Empty. Anything on your mind? Type it above.",
  next: "Nothing to do yet. Add a task above, or move one here from the Inbox.",
  waiting: "You're not waiting on anyone.",
  scheduled: "Nothing scheduled.",
  someday: "No maybes parked here.",
  done: "Nothing finished yet.",
};

// ---------- dates (local calendar dates, YYYY-MM-DD) ----------

const toUTC = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const diff = (a: string, b: string) => Math.round((toUTC(b) - toUTC(a)) / 86400000);
export const shortDate = (s: string) =>
  new Date(toUTC(s)).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
export const longDate = (s: string) =>
  new Date(toUTC(s)).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export function dueLabel(today: string, due: string): { text: string; tone: "danger" | "warn" | "" } {
  const d = diff(today, due);
  if (d < 0) return { text: `Overdue · ${shortDate(due)}`, tone: "danger" };
  if (d === 0) return { text: "Due today", tone: "warn" };
  if (d === 1) return { text: "Due tomorrow", tone: "" };
  if (d < 7) return { text: `Due ${new Date(toUTC(due)).toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" })}`, tone: "" };
  return { text: `Due ${shortDate(due)}`, tone: "" };
}
