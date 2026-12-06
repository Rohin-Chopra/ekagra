import { daysBetween, parseDateInput, ymd } from "./dates.js";
import type { BucketFile, TaskStore } from "./types.js";
import { BUCKETS, type Bucket, type Task, cleanTitle, newId, peopleOf, projectsOf, tagsOf } from "./task.js";

export const TODAY_LIMIT = 3;
export const STALE_AFTER_DAYS = 14;

/** Task plus derived fields — what the CLI prints and the MCP server returns. */
export interface TaskView extends Task {
  tags: string[];
  projects: string[];
  people: string[];
  ageDays?: number;
  overdue: boolean;
}

export interface AddInput {
  title: string;
  bucket?: Bucket;
  due?: string;
}

export interface EditInput {
  title?: string;
  /** null clears the due date. */
  due?: string | null;
}

export interface ListFilter {
  bucket?: Bucket | Bucket[];
  tag?: string;
  project?: string;
  person?: string;
  search?: string;
  /** Include the done bucket when no bucket is given. Default false. */
  includeDone?: boolean;
}

type State = Map<Bucket, BucketFile>;

/**
 * All task operations. The CLI and the MCP server are thin wrappers over this,
 * so humans and agents always get identical behaviour.
 */
export class Ekagra {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    readonly store: TaskStore,
    private readonly now: () => Date = () => new Date(),
  ) {}

  date(): string {
    return ymd(this.now());
  }

  parseDate(input: string): string {
    return parseDateInput(input, this.now());
  }

  // ---------- reads ----------

  async get(ref: string): Promise<TaskView> {
    return this.run(async (s) => this.view(this.find(s, ref).task));
  }

  async list(filter: ListFilter = {}): Promise<TaskView[]> {
    return this.run(async (s) => {
      const buckets = filter.bucket
        ? ([] as Bucket[]).concat(filter.bucket)
        : BUCKETS.filter((b) => filter.includeDone || b !== "done");
      const q = filter.search?.toLowerCase();
      return buckets
        .flatMap((b) => s.get(b)!.tasks)
        .map((t) => this.view(t))
        .filter((t) => !filter.tag || t.tags.includes(strip(filter.tag, "#")))
        .filter((t) => !filter.project || t.projects.includes(strip(filter.project, "+")))
        .filter((t) => !filter.person || t.people.includes(strip(filter.person, "@")))
        .filter((t) => !q || t.title.toLowerCase().includes(q));
    });
  }

  /** Your daily view: the tasks you picked for today, plus anything due today or overdue. */
  async today(): Promise<{ date: string; picked: TaskView[]; due: TaskView[]; limit: number }> {
    return this.run(async (s) => {
      const date = this.date();
      const open = this.openTasks(s).map((t) => this.view(t));
      const picked = open.filter((t) => t.today === date);
      const due = open
        .filter((t) => t.today !== date && t.due !== undefined && t.due <= date)
        .sort((a, b) => a.due!.localeCompare(b.due!));
      return { date, picked, due, limit: TODAY_LIMIT };
    });
  }

  /** Everything you need for the weekly review, in the order you should go through it. */
  async review() {
    return this.run(async (s) => {
      const date = this.date();
      const v = (b: Bucket) => s.get(b)!.tasks.filter((t) => !t.done).map((t) => this.view(t));
      const open = this.openTasks(s).map((t) => this.view(t));
      const soon = open.filter((t) => t.due && !t.overdue && daysBetween(date, t.due) <= 7);
      return {
        date,
        steps: [
          "1. Empty the inbox: turn each item into a next action, schedule it, delegate it (waiting), park it (someday) or delete it.",
          "2. Chase everything in waiting that's getting old.",
          "3. Deal with overdue items: do, reschedule or drop.",
          "4. Look at what's due in the next 7 days.",
          "5. Prune stale next actions: still relevant? If not, someday or delete.",
          "6. Skim someday: promote anything that's now worth doing.",
        ],
        inbox: v("inbox"),
        waiting: v("waiting").sort((a, b) => (b.ageDays ?? 0) - (a.ageDays ?? 0)),
        overdue: open.filter((t) => t.overdue).sort((a, b) => a.due!.localeCompare(b.due!)),
        dueThisWeek: soon.sort((a, b) => a.due!.localeCompare(b.due!)),
        staleNext: v("next").filter((t) => (t.ageDays ?? 0) >= STALE_AFTER_DAYS),
        someday: v("someday"),
        counts: Object.fromEntries(BUCKETS.map((b) => [b, s.get(b)!.tasks.length])) as Record<Bucket, number>,
      };
    });
  }

  // ---------- writes ----------

  async add(input: AddInput): Promise<TaskView> {
    const title = cleanTitle(input.title ?? "");
    if (!title) throw new Error("Task title can't be empty.");
    const due = input.due ? this.parseDate(input.due) : undefined;
    const bucket = input.bucket ?? "inbox";
    return this.mutate(`add: ${title}`, [bucket], (s) => {
      const task: Task = { id: newId(this.ids(s)), title, done: bucket === "done", bucket, due, created: this.date() };
      if (task.done) task.completed = this.date();
      s.get(bucket)!.tasks.push(task);
      return this.view(task);
    });
  }

  async move(ref: string, to: Bucket): Promise<TaskView> {
    return this.mutate(`move to ${to}: ${ref}`, BUCKETS, (s) => {
      const { task, index } = this.find(s, ref);
      if (task.bucket === to) return this.view(task);
      s.get(task.bucket)!.tasks.splice(index, 1);
      task.bucket = to;
      if (to === "done") {
        task.done = true;
        task.completed = this.date();
        task.today = undefined;
      } else {
        task.done = false;
        task.completed = undefined;
      }
      s.get(to)!.tasks.push(task);
      return this.view(task);
    });
  }

  complete(ref: string): Promise<TaskView> {
    return this.move(ref, "done");
  }

  async edit(ref: string, patch: EditInput): Promise<TaskView> {
    const due = patch.due === null ? null : patch.due ? this.parseDate(patch.due) : undefined;
    const title = patch.title !== undefined ? cleanTitle(patch.title) : undefined;
    if (title === "") throw new Error("Task title can't be empty.");
    return this.mutate(`edit: ${ref}`, BUCKETS, (s) => {
      const { task } = this.find(s, ref);
      if (title) task.title = title;
      if (due === null) task.due = undefined;
      else if (due) task.due = due;
      return this.view(task);
    });
  }

  async remove(ref: string): Promise<TaskView> {
    return this.mutate(`delete: ${ref}`, BUCKETS, (s) => {
      const { task, index } = this.find(s, ref);
      s.get(task.bucket)!.tasks.splice(index, 1);
      return this.view(task);
    });
  }

  /** Pick tasks for today. Over the limit still works, but comes back with a warning. */
  async pickToday(refs: string[]): Promise<{ picked: TaskView[]; totalToday: number; warning?: string }> {
    return this.mutate(`pick today: ${refs.join(", ")}`, BUCKETS, (s) => {
      const date = this.date();
      const picked = refs.map((r) => {
        const { task } = this.find(s, r);
        if (task.done) throw new Error(`Task ${task.id} is already done.`);
        task.today = date;
        return this.view(task);
      });
      const totalToday = this.openTasks(s).filter((t) => t.today === date).length;
      const warning =
        totalToday > TODAY_LIMIT
          ? `You've picked ${totalToday} tasks for today. Keep it to ${TODAY_LIMIT} so they actually get done.`
          : undefined;
      return { picked, totalToday, warning };
    });
  }

  /** Unpick specific tasks, or clear today's picks entirely when no refs are given. */
  async unpickToday(refs?: string[]): Promise<number> {
    return this.mutate("unpick today", BUCKETS, (s) => {
      const targets = refs?.length ? refs.map((r) => this.find(s, r).task) : this.openTasks(s);
      let n = 0;
      for (const t of targets) {
        if (t.today) {
          t.today = undefined;
          n++;
        }
      }
      return n;
    });
  }

  // ---------- internals ----------

  /**
   * Serialises every operation: an in-process queue (parallel agent calls) plus the store's
   * cross-process lock (CLI, MCP server and web UI running at the same time).
   * Reads take the lock too, because loading can assign ids to hand-written lines.
   */
  private run<T>(fn: (s: State) => Promise<T>): Promise<T> {
    const next = this.queue.then(() => this.store.withLock(async () => fn(await this.load())));
    this.queue = next.catch(() => undefined);
    return next;
  }

  private mutate<T>(message: string, touched: readonly Bucket[], fn: (s: State) => T): Promise<T> {
    return this.run(async (s) => {
      const result = fn(s);
      for (const b of touched) await this.store.write(b, s.get(b)!);
      await this.store.commit(`ekagra ${message}`);
      return result;
    });
  }

  private async load(): Promise<State> {
    const s: State = new Map();
    for (const b of BUCKETS) s.set(b, await this.store.read(b));
    // Hand-written lines (no id yet) get an id the first time they're seen.
    const taken = this.ids(s);
    for (const b of BUCKETS) {
      const file = s.get(b)!;
      let changed = false;
      for (const t of file.tasks) {
        if (!t.id || taken.has(`dup:${t.id}`)) {
          t.id = newId(taken);
          changed = true;
        }
        taken.add(`dup:${t.id}`);
        taken.add(t.id);
        if (!t.created) {
          t.created = this.date();
          changed = true;
        }
      }
      if (changed && this.store.isInitialised()) await this.store.write(b, file);
    }
    return s;
  }

  private ids(s: State): Set<string> {
    return new Set([...s.values()].flatMap((f) => f.tasks.map((t) => t.id)).filter(Boolean));
  }

  private openTasks(s: State): Task[] {
    return BUCKETS.filter((b) => b !== "done").flatMap((b) => s.get(b)!.tasks.filter((t) => !t.done));
  }

  /** Finds by exact id, then by unique id prefix, then by unique title match. */
  private find(s: State, ref: string): { task: Task; index: number } {
    const r = ref.trim().toLowerCase();
    if (!r) throw new Error("Give a task id.");
    const all = BUCKETS.flatMap((b) => s.get(b)!.tasks.map((task, index) => ({ task, index })));
    const exact = all.filter((x) => x.task.id === r);
    if (exact.length === 1) return exact[0];
    const prefix = all.filter((x) => x.task.id.startsWith(r));
    if (prefix.length === 1) return prefix[0];
    const byTitle = all.filter((x) => !x.task.done && x.task.title.toLowerCase().includes(r));
    if (prefix.length === 0 && byTitle.length === 1) return byTitle[0];
    const matches = prefix.length ? prefix : byTitle;
    if (matches.length > 1) {
      const list = matches.slice(0, 5).map((x) => `${x.task.id} (${x.task.title})`).join(", ");
      throw new Error(`"${ref}" matches more than one task: ${list}. Use the full id.`);
    }
    throw new Error(`No task matches "${ref}".`);
  }

  private view(t: Task): TaskView {
    const date = this.date();
    return {
      ...t,
      tags: tagsOf(t.title),
      projects: projectsOf(t.title),
      people: peopleOf(t.title),
      ageDays: t.created ? daysBetween(t.created, date) : undefined,
      overdue: !t.done && !!t.due && t.due < date,
    };
  }
}

function strip(s: string, prefix: string): string {
  return s.startsWith(prefix) ? s.slice(1) : s;
}
