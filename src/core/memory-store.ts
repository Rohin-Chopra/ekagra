import { BUCKETS, BUCKET_TITLES, type Bucket } from "./task.js";
import type { BucketFile, TaskStore } from "./types.js";

/**
 * In-memory store with optional persistence hooks. Runs anywhere (no Node APIs);
 * the browser demo uses it with localStorage.
 */
export class MemoryStore implements TaskStore {
  readonly dir = "memory";
  private data = new Map<Bucket, BucketFile>();

  constructor(
    initial?: Partial<Record<Bucket, BucketFile>>,
    private readonly onWrite?: (snapshot: Record<Bucket, BucketFile>) => void,
  ) {
    for (const b of BUCKETS) this.data.set(b, clone(initial?.[b] ?? { header: [`# ${BUCKET_TITLES[b]}`], tasks: [] }));
  }

  async init() {
    return [];
  }
  isInitialised() {
    return true;
  }
  async read(b: Bucket) {
    return clone(this.data.get(b)!);
  }
  async write(b: Bucket, file: BucketFile) {
    this.data.set(b, clone(file));
    this.onWrite?.(this.snapshot());
  }
  withLock<T>(fn: () => Promise<T>) {
    return fn();
  }
  async commit() {}

  snapshot(): Record<Bucket, BucketFile> {
    return Object.fromEntries(BUCKETS.map((b) => [b, clone(this.data.get(b)!)])) as Record<Bucket, BucketFile>;
  }
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}
