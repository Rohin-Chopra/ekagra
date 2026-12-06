export const BUCKETS = ["inbox", "next", "waiting", "scheduled", "someday", "done"] as const;
export type Bucket = (typeof BUCKETS)[number];

export const BUCKET_TITLES: Record<Bucket, string> = {
  inbox: "Inbox",
  next: "Next Actions",
  waiting: "Waiting On",
  scheduled: "Scheduled",
  someday: "Someday / Maybe",
  done: "Done",
};

export function isBucket(s: string): s is Bucket {
  return (BUCKETS as readonly string[]).includes(s);
}

/**
 * One task = one markdown checkbox line:
 *   - [ ] Email Sam about the launch +website #quick @sam due:2026-12-10 id:k3f9a2 created:2026-12-06
 *
 * The title keeps #tags, +projects and @people inline so the file reads naturally.
 * Only the key:value metadata (id, due, today, created, done) is pulled out.
 */
export interface Task {
  id: string;
  title: string;
  done: boolean;
  bucket: Bucket;
  due?: string;
  /** Date this task was picked for "today" (your daily top 3). */
  today?: string;
  created?: string;
  /** Date completed. Stored as done:YYYY-MM-DD. */
  completed?: string;
}

const LINE_RE = /^\s*[-*] \[( |x|X)\] (.*)$/;
const META_RE = /^(id|due|today|created|done):(\S+)$/;

export function isTaskLine(line: string): boolean {
  return LINE_RE.test(line);
}

export function parseLine(line: string, bucket: Bucket): Task | null {
  const m = LINE_RE.exec(line);
  if (!m) return null;
  const words = m[2].trim().split(/\s+/).filter(Boolean);
  const titleWords: string[] = [];
  const meta: Record<string, string> = {};
  for (const w of words) {
    const mm = META_RE.exec(w);
    if (mm) meta[mm[1]] = mm[2];
    else titleWords.push(w);
  }
  return {
    id: meta.id ?? "",
    title: titleWords.join(" "),
    done: m[1].toLowerCase() === "x",
    bucket,
    due: meta.due,
    today: meta.today,
    created: meta.created,
    completed: meta.done,
  };
}

export function serializeTask(t: Task): string {
  const parts = [`- [${t.done ? "x" : " "}]`, t.title];
  if (t.due) parts.push(`due:${t.due}`);
  if (t.today) parts.push(`today:${t.today}`);
  if (t.created) parts.push(`created:${t.created}`);
  if (t.completed) parts.push(`done:${t.completed}`);
  parts.push(`id:${t.id}`);
  return parts.join(" ");
}

function collect(title: string, re: RegExp): string[] {
  return [...title.matchAll(re)].map((m) => m[1]);
}

export const tagsOf = (title: string) => collect(title, /(?:^|\s)#([\w-]+)/g);
export const projectsOf = (title: string) => collect(title, /(?:^|\s)\+([\w-]+)/g);
export const peopleOf = (title: string) => collect(title, /(?:^|\s)@([\w.-]+)/g);

/** Strips metadata-looking words from user text so they can't be mistaken for real metadata. */
export function cleanTitle(title: string): string {
  return title
    .split(/\s+/)
    .filter((w) => w && !META_RE.test(w))
    .join(" ");
}

export function newId(taken: Set<string>): string {
  for (;;) {
    const id = Math.random().toString(36).slice(2, 8).padEnd(6, "0");
    if (!taken.has(id)) return id;
  }
}
