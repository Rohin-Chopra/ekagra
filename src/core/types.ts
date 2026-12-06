import type { Bucket, Task } from "./task.js";

export interface BucketFile {
  /** Every non-task line (title, your own notes) — kept as-is at the top of the file. */
  header: string[];
  tasks: Task[];
}

/**
 * Where tasks live. The core never touches the filesystem directly, so the same logic runs
 * on markdown files (MarkdownStore) and in a browser tab (MemoryStore, used by the live demo).
 */
export interface TaskStore {
  readonly dir: string;
  init(): Promise<unknown>;
  isInitialised(): boolean;
  read(b: Bucket): Promise<BucketFile>;
  write(b: Bucket, data: BucketFile): Promise<void>;
  withLock<T>(fn: () => Promise<T>): Promise<T>;
  commit(message: string): Promise<void>;
}
