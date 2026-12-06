import { promises as fs, existsSync } from "node:fs";
import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { BUCKETS, BUCKET_TITLES, type Bucket, type Task, isTaskLine, parseLine, serializeTask } from "./task.js";
import type { BucketFile, TaskStore } from "./types.js";

export type { BucketFile, TaskStore } from "./types.js";

export function resolveDir(explicit?: string): string {
  return path.resolve(explicit ?? process.env.EKAGRA_DIR ?? path.join(os.homedir(), ".ekagra"));
}

/** Reads and writes one markdown file per bucket: inbox.md, next.md, ... */
export class Store implements TaskStore {
  constructor(readonly dir: string) {}

  file(b: Bucket): string {
    return path.join(this.dir, `${b}.md`);
  }

  async init(): Promise<string[]> {
    await fs.mkdir(this.dir, { recursive: true });
    const created: string[] = [];
    const ignore = path.join(this.dir, ".gitignore");
    if (!existsSync(ignore)) await fs.writeFile(ignore, ".lock\n*.tmp\n", "utf8");
    for (const b of BUCKETS) {
      if (!existsSync(this.file(b))) {
        await this.write(b, { header: defaultHeader(b), tasks: [] });
        created.push(this.file(b));
      }
    }
    return created;
  }

  isInitialised(): boolean {
    return existsSync(this.file("inbox"));
  }

  async read(b: Bucket): Promise<BucketFile> {
    let text: string;
    try {
      text = await fs.readFile(this.file(b), "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return { header: defaultHeader(b), tasks: [] };
      throw e;
    }
    const header: string[] = [];
    const tasks: Task[] = [];
    for (const line of text.split(/\r?\n/)) {
      if (isTaskLine(line)) {
        const t = parseLine(line, b);
        if (t && t.title) tasks.push(t);
      } else {
        header.push(line);
      }
    }
    while (header.length && header[header.length - 1].trim() === "") header.pop();
    return { header: header.length ? header : defaultHeader(b), tasks };
  }

  /** Atomic write (temp file + rename) so a crash never leaves a half-written list. */
  async write(b: Bucket, data: BucketFile): Promise<void> {
    await fs.mkdir(this.dir, { recursive: true });
    const body = [...data.header, "", ...data.tasks.map(serializeTask)].join("\n").trimEnd() + "\n";
    const tmp = `${this.file(b)}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmp, body, "utf8");
    await fs.rename(tmp, this.file(b));
  }

  /**
   * Cross-process lock (an O_EXCL lockfile). The CLI, the MCP server and the web UI are separate
   * processes, so every read-modify-write must hold this. Stale locks (crashed process) expire.
   */
  async withLock<T>(fn: () => Promise<T>): Promise<T> {
    await fs.mkdir(this.dir, { recursive: true });
    const lock = path.join(this.dir, ".lock");
    const started = Date.now();
    for (;;) {
      try {
        const h = await fs.open(lock, "wx");
        await h.writeFile(String(process.pid));
        await h.close();
        break;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
        try {
          const st = await fs.stat(lock);
          if (Date.now() - st.mtimeMs > STALE_LOCK_MS) {
            await fs.rm(lock, { force: true });
            continue;
          }
        } catch {
          continue; // lock vanished between open and stat — retry immediately
        }
        if (Date.now() - started > LOCK_TIMEOUT_MS) {
          throw new Error(`Task folder is busy (${lock}). If nothing else is running, delete that file.`);
        }
        await new Promise((r) => setTimeout(r, 10 + Math.random() * 30));
      }
    }
    try {
      return await fn();
    } finally {
      await fs.rm(lock, { force: true });
    }
  }

  /** If the folder is a git repo and EKAGRA_GIT_COMMIT=1, commit every change (free audit log). */
  async commit(message: string): Promise<void> {
    if (process.env.EKAGRA_GIT_COMMIT !== "1" || !existsSync(path.join(this.dir, ".git"))) return;
    const git = (args: string[]) =>
      new Promise<void>((resolve) => execFile("git", ["-C", this.dir, ...args], () => resolve()));
    await git(["add", "-A"]);
    await git(["commit", "-q", "-m", message]);
  }
}

const STALE_LOCK_MS = 10_000;
const LOCK_TIMEOUT_MS = 8_000;

function defaultHeader(b: Bucket): string[] {
  return [`# ${BUCKET_TITLES[b]}`];
}
