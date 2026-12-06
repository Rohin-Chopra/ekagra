import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { Ekagra, Store, parseDateInput, parseLine, serializeTask } from "../src/index.js";

let dir: string;
let clock = new Date(2026, 11, 7); // Mon 7 Dec 2026
const make = () => new Ekagra(new Store(dir), () => clock);

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "gtd-"));
  clock = new Date(2026, 11, 7);
  await new Store(dir).init();
});

describe("markdown format", () => {
  it("round-trips a task line and keeps inline tags in the title", () => {
    const line = "- [ ] Email @sam about +website #quick due:2026-12-10 created:2026-12-06 id:abc123";
    const t = parseLine(line, "next")!;
    expect(t).toMatchObject({ id: "abc123", title: "Email @sam about +website #quick", due: "2026-12-10", done: false });
    expect(serializeTask(t)).toBe(line);
  });

  it("gives hand-written lines an id and keeps your notes", async () => {
    await writeFile(path.join(dir, "inbox.md"), "# Inbox\n\nMy notes stay here.\n\n- [ ] Typed this by hand\n");
    const [t] = await make().list({ bucket: "inbox" });
    expect(t.title).toBe("Typed this by hand");
    expect(t.id).toMatch(/^[a-z0-9]{6}$/);
    const file = await readFile(path.join(dir, "inbox.md"), "utf8");
    expect(file).toContain("My notes stay here.");
    expect(file).toContain(`id:${t.id}`);
  });

  it("strips metadata-looking words from titles so they can't fake metadata", async () => {
    const t = await make().add({ title: "Do thing id:hacked due:nope" });
    expect(t.title).toBe("Do thing");
    expect(t.id).not.toBe("hacked");
  });
});

describe("dates", () => {
  it("parses natural input", () => {
    expect(parseDateInput("today", clock)).toBe("2026-12-07");
    expect(parseDateInput("tomorrow", clock)).toBe("2026-12-08");
    expect(parseDateInput("+2w", clock)).toBe("2026-12-21");
    expect(parseDateInput("fri", clock)).toBe("2026-12-11");
    expect(parseDateInput("mon", clock)).toBe("2026-12-14"); // next Monday, not today
    expect(() => parseDateInput("2026-02-30", clock)).toThrow();
    expect(() => parseDateInput("soon", clock)).toThrow();
  });
});

describe("workflow", () => {
  it("captures to inbox, clarifies, completes", async () => {
    const g = make();
    const t = await g.add({ title: "Book dentist #phone" });
    expect(t.bucket).toBe("inbox");
    expect((await g.move(t.id, "next")).bucket).toBe("next");
    const d = await g.complete(t.id.slice(0, 3));
    expect(d).toMatchObject({ bucket: "done", done: true, completed: "2026-12-07" });
    expect(await g.list()).toHaveLength(0);
    expect(await g.list({ includeDone: true })).toHaveLength(1);
  });

  it("finds tasks by unique title fragment and refuses ambiguous refs", async () => {
    const g = make();
    await g.add({ title: "Renew passport" });
    await g.add({ title: "Renew car rego" });
    expect((await g.get("passport")).title).toBe("Renew passport");
    await expect(g.get("renew")).rejects.toThrow(/more than one/);
    await expect(g.get("zzz")).rejects.toThrow(/No task/);
  });

  it("filters by tag, project and person", async () => {
    const g = make();
    await g.add({ title: "Call @alex re +launch #phone" });
    await g.add({ title: "Write copy +launch" });
    expect(await g.list({ project: "+launch" })).toHaveLength(2);
    expect(await g.list({ tag: "phone" })).toHaveLength(1);
    expect(await g.list({ person: "@alex" })).toHaveLength(1);
  });

  it("warns when you pick more than 3 for today, and done tasks drop off", async () => {
    const g = make();
    const ids = [];
    for (const n of [1, 2, 3, 4]) ids.push((await g.add({ title: `Task ${n}`, bucket: "next" })).id);
    expect((await g.pickToday(ids.slice(0, 3))).warning).toBeUndefined();
    const r = await g.pickToday([ids[3]]);
    expect(r.totalToday).toBe(4);
    expect(r.warning).toMatch(/Keep it to 3/);
    await g.complete(ids[0]);
    expect((await g.today()).picked).toHaveLength(3);
    expect(await g.unpickToday()).toBe(3);
  });

  it("today shows due and overdue items; review surfaces what needs attention", async () => {
    const g = make();
    await g.add({ title: "Old inbox thing" });
    const w = await g.add({ title: "Quote from @builder", bucket: "waiting" });
    await g.add({ title: "Pay bill", bucket: "scheduled", due: "2026-12-05" });
    await g.add({ title: "Submit form", bucket: "next", due: "2026-12-10" });
    clock = new Date(2026, 11, 28); // three weeks later
    const t = await g.today();
    expect(t.due.map((x) => x.title)).toEqual(["Pay bill", "Submit form"]);
    const r = await g.review();
    expect(r.inbox).toHaveLength(1);
    expect(r.waiting[0]).toMatchObject({ id: w.id, ageDays: 21 });
    expect(r.overdue).toHaveLength(2);
    expect(r.staleNext.map((x) => x.title)).toEqual(["Submit form"]);
  });

  it("serialises concurrent writes (parallel agent calls don't lose tasks)", async () => {
    const g = make();
    await Promise.all(Array.from({ length: 20 }, (_, i) => g.add({ title: `Parallel ${i}` })));
    expect(await g.list({ bucket: "inbox" })).toHaveLength(20);
  });

  it("edits title and clears due", async () => {
    const g = make();
    const t = await g.add({ title: "Draft", due: "tomorrow" });
    const e = await g.edit(t.id, { title: "Draft the proposal", due: null });
    expect(e).toMatchObject({ title: "Draft the proposal", due: undefined });
  });
});

describe("cross-process safety", () => {
  it("two independent instances writing at once don't lose tasks (lockfile)", async () => {
    const a = new Ekagra(new Store(dir), () => clock);
    const b = new Ekagra(new Store(dir), () => clock);
    await Promise.all(
      Array.from({ length: 15 }, (_, i) => [a.add({ title: `A${i}` }), b.add({ title: `B${i}` })]).flat(),
    );
    expect(await a.list({ bucket: "inbox" })).toHaveLength(30);
  });
});
