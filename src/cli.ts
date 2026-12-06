#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { Command } from "commander";
import { Ekagra, type TaskView } from "./core/ekagra.js";
import { Store, resolveDir } from "./core/store.js";
import { BUCKETS, BUCKET_TITLES, type Bucket, isBucket } from "./core/task.js";
import { VERSION } from "./version.js";

const program = new Command();
program
  .name("ekagra")
  .description("ekagra: local-first tasks in plain markdown. Capture fast, decide later, review weekly.")
  .version(VERSION)
  .option("--dir <path>", "task folder (default: $EKAGRA_DIR or ~/.ekagra)")
  .option("--json", "machine-readable output");

function gtd(): Ekagra {
  return new Ekagra(new Store(resolveDir(program.opts().dir)));
}

const json = () => Boolean(program.opts().json);

function bucketArg(b: string): Bucket {
  if (!isBucket(b)) throw new Error(`Unknown list "${b}". Use one of: ${BUCKETS.join(", ")}.`);
  return b;
}

function line(t: TaskView): string {
  const flags = [
    t.due ? (t.overdue ? `OVERDUE ${t.due}` : `due ${t.due}`) : "",
    t.today ? "★ today" : "",
  ].filter(Boolean);
  return `  ${t.id}  ${t.done ? "✓ " : ""}${t.title}${flags.length ? `  (${flags.join(", ")})` : ""}`;
}

function print(tasks: TaskView[], emptyMsg = "  (nothing here)") {
  if (json()) return console.log(JSON.stringify(tasks, null, 2));
  console.log(tasks.length ? tasks.map(line).join("\n") : emptyMsg);
}

function grouped(tasks: TaskView[]) {
  if (json()) return console.log(JSON.stringify(tasks, null, 2));
  for (const b of BUCKETS) {
    const inB = tasks.filter((t) => t.bucket === b);
    if (!inB.length) continue;
    console.log(`\n${BUCKET_TITLES[b]} (${inB.length})`);
    print(inB);
  }
  if (!tasks.length) console.log("Nothing here. Capture something: ekagra add \"...\"");
}

function done(msg: string, data?: unknown) {
  if (json()) console.log(JSON.stringify(data ?? { ok: true }, null, 2));
  else console.log(msg);
}

program
  .command("init")
  .description("create the task folder and its markdown lists")
  .option("--git", "also make it a git repo (set EKAGRA_GIT_COMMIT=1 to auto-commit each change)")
  .action(async (o) => {
    const store = new Store(resolveDir(program.opts().dir));
    const created = await store.init();
    if (o.git && !existsSync(path.join(store.dir, ".git"))) {
      execFileSync("git", ["init", "-q", store.dir]);
    }
    done(
      `Ready: ${store.dir}${created.length ? ` (created ${created.length} lists)` : ""}\n\nNext:\n  ekagra ui                                  open the app\n  ekagra add "Something on your mind"        capture from here\n  claude mcp add ekagra -- ekagra-mcp    let Claude Code manage it`,
      { dir: store.dir, created },
    );
  });

program
  .command("add <text...>")
  .alias("a")
  .description('capture a task (goes to inbox). Inline: #tag +project @person')
  .option("-l, --list <list>", "put straight into a list instead of inbox")
  .option("-d, --due <date>", "YYYY-MM-DD, today, tomorrow, +3d, +2w, fri")
  .action(async (text: string[], o) => {
    const t = await gtd().add({ title: text.join(" "), bucket: o.list ? bucketArg(o.list) : undefined, due: o.due });
    done(`Added to ${t.bucket}:\n${line(t)}`, t);
  });

program
  .command("ls [list]")
  .alias("list")
  .description(`show tasks (lists: ${BUCKETS.join(", ")})`)
  .option("-t, --tag <tag>")
  .option("-p, --project <project>")
  .option("-w, --person <person>")
  .option("-s, --search <text>")
  .option("-a, --all", "include done")
  .action(async (list: string | undefined, o) => {
    const tasks = await gtd().list({
      bucket: list ? bucketArg(list) : undefined,
      tag: o.tag,
      project: o.project,
      person: o.person,
      search: o.search,
      includeDone: o.all,
    });
    list ? print(tasks) : grouped(tasks);
  });

program
  .command("mv <id> <list>")
  .alias("move")
  .description("move a task to another list (this is how you clarify the inbox)")
  .action(async (id: string, list: string) => {
    const t = await gtd().move(id, bucketArg(list));
    done(`Moved to ${t.bucket}:\n${line(t)}`, t);
  });

for (const b of ["next", "waiting", "scheduled", "someday"] as const) {
  program
    .command(`${b} <id>`)
    .description(`shortcut for: ekagra mv <id> ${b}`)
    .action(async (id: string) => {
      const t = await gtd().move(id, b);
      done(`Moved to ${b}:\n${line(t)}`, t);
    });
}

program
  .command("done <ids...>")
  .alias("x")
  .description("mark tasks done")
  .action(async (ids: string[]) => {
    const g = gtd();
    const out = [];
    for (const id of ids) out.push(await g.complete(id));
    done(out.map((t) => `Done ✓ ${t.title}`).join("\n"), out);
  });

program
  .command("edit <id>")
  .description("change a task's title or due date")
  .option("--title <text>")
  .option("-d, --due <date>")
  .option("--no-due", "clear the due date")
  .action(async (id: string, o) => {
    // commander sets due=false for --no-due
    const due = o.due === false ? null : o.due;
    const t = await gtd().edit(id, { title: o.title, due });
    done(`Updated:\n${line(t)}`, t);
  });

program
  .command("rm <id>")
  .description("delete a task for good (use 'done' if you finished it)")
  .action(async (id: string) => {
    const t = await gtd().remove(id);
    done(`Deleted: ${t.title}`, t);
  });

program
  .command("today [ids...]")
  .description("show today, or pick tasks for today (aim for 3)")
  .option("--clear", "unpick everything for today")
  .option("--drop", "unpick the given ids instead of picking them")
  .action(async (ids: string[], o) => {
    const g = gtd();
    if (o.clear) return done(`Cleared ${await g.unpickToday()} picks.`);
    if (ids.length && o.drop) return done(`Unpicked ${await g.unpickToday(ids)}.`);
    if (ids.length) {
      const r = await g.pickToday(ids);
      if (json()) return console.log(JSON.stringify(r, null, 2));
      console.log(`Picked for today (${r.totalToday}):`);
      print(r.picked);
      if (r.warning) console.log(`\n⚠ ${r.warning}`);
      return;
    }
    const t = await g.today();
    if (json()) return console.log(JSON.stringify(t, null, 2));
    console.log(`Today ${t.date}`);
    print(t.picked, `  Nothing picked yet. Choose up to ${t.limit}: ekagra today <id> <id> <id>`);
    if (t.due.length) {
      console.log("\nDue / overdue");
      print(t.due);
    }
  });

program
  .command("review")
  .description("weekly review: walks through inbox, waiting, overdue, due soon, stale")
  .action(async () => {
    const r = await gtd().review();
    if (json()) return console.log(JSON.stringify(r, null, 2));
    console.log(`Weekly review — ${r.date}\n`);
    const section = (title: string, tasks: TaskView[], hint: string) => {
      console.log(`${title} (${tasks.length})`);
      print(tasks, `  ✓ ${hint}`);
      console.log("");
    };
    section("1. Inbox — clarify every item", r.inbox, "inbox zero");
    section("2. Waiting on — chase the old ones", r.waiting, "nothing outstanding");
    section("3. Overdue — do, reschedule or drop", r.overdue, "nothing overdue");
    section("4. Due in the next 7 days", r.dueThisWeek, "clear week");
    section("5. Stale next actions (14+ days)", r.staleNext, "nothing stale");
    console.log(`6. Someday: ${r.someday.length} items — skim with: ekagra ls someday`);
  });

program
  .command("ui")
  .description("open the web UI on localhost (live-updates when the CLI or an agent changes tasks)")
  .option("--port <port>", "port", "4321")
  .option("--no-open", "don't open a browser")
  .option("--allow-host <host...>", "also accept this Host header (e.g. your Tailscale name). The UI has no login; never expose it publicly")
  .action(async (o) => {
    const { startServer } = await import("./server.js");
    const port = Number(o.port);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`Bad port "${o.port}".`);
    const srv = await startServer(gtd(), { port, allowHosts: o.allowHost });
    console.log(`ekagra UI → ${srv.url}  (tasks in ${resolveDir(program.opts().dir)})\nCtrl+C to stop.`);
    if (o.open) {
      const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
      const args = process.platform === "win32" ? ["/c", "start", "", srv.url] : [srv.url];
      try {
        execFileSync(cmd, args, { stdio: "ignore" });
      } catch {
        /* no browser available — the URL is printed above */
      }
    }
    const stop = async () => {
      await srv.close();
      process.exit(0);
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
  });

program.parseAsync().catch((e: Error) => {
  if (json()) console.error(JSON.stringify({ error: e.message }));
  else console.error(`✗ ${e.message}`);
  process.exit(1);
});
