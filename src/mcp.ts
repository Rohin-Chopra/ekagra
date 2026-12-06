#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { Ekagra } from "./core/ekagra.js";
import { Store, resolveDir } from "./core/store.js";
import { BUCKETS } from "./core/task.js";
import { VERSION } from "./version.js";

const store = new Store(resolveDir());
const gtd = new Ekagra(store);

const server = new McpServer({ name: "ekagra", version: VERSION });

const list = z
  .enum(BUCKETS)
  .describe(
    "inbox = unprocessed capture; next = concrete next actions; waiting = blocked on someone (put @person in title); scheduled = has a date; someday = maybe later; done",
  );
const ref = z.string().min(1).describe("Task id (or a unique id prefix / title fragment)");
const date = z.string().describe("YYYY-MM-DD, today, tomorrow, +3d, +2w, or a weekday like fri");

type Result = { content: { type: "text"; text: string }[]; isError?: boolean };

function tool<T>(fn: (args: T) => Promise<unknown>): (args: T) => Promise<Result> {
  return async (args: T) => {
    try {
      if (!store.isInitialised()) await store.init();
      const data = await fn(args);
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    } catch (e) {
      return { content: [{ type: "text", text: (e as Error).message }], isError: true };
    }
  };
}

server.registerTool(
  "add_task",
  {
    description:
      "Capture a task. Default to the inbox unless the user clearly said where it belongs. " +
      "Write the title as a concrete next action (verb first). Inline #tags, +project and @person are supported.",
    inputSchema: { title: z.string().min(1), list: list.optional(), due: date.optional() },
  },
  tool(async ({ title, list, due }: { title: string; list?: (typeof BUCKETS)[number]; due?: string }) =>
    gtd.add({ title, bucket: list, due }),
  ),
);

server.registerTool(
  "list_tasks",
  {
    description: "List tasks, optionally filtered. With no list given, returns every open task across all lists.",
    inputSchema: {
      list: list.optional(),
      tag: z.string().optional(),
      project: z.string().optional(),
      person: z.string().optional(),
      search: z.string().optional(),
      include_done: z.boolean().optional(),
    },
  },
  tool(async (a: { list?: (typeof BUCKETS)[number]; tag?: string; project?: string; person?: string; search?: string; include_done?: boolean }) =>
    gtd.list({ bucket: a.list, tag: a.tag, project: a.project, person: a.person, search: a.search, includeDone: a.include_done }),
  ),
);

server.registerTool(
  "move_task",
  {
    description: "Move a task to another list. Moving to 'done' completes it. Use this to clarify inbox items.",
    inputSchema: { id: ref, list },
  },
  tool(async ({ id, list }: { id: string; list: (typeof BUCKETS)[number] }) => gtd.move(id, list)),
);

server.registerTool(
  "complete_task",
  { description: "Mark a task done.", inputSchema: { id: ref } },
  tool(async ({ id }: { id: string }) => gtd.complete(id)),
);

server.registerTool(
  "edit_task",
  {
    description: "Change a task's title and/or due date. Pass clear_due=true to remove the due date.",
    inputSchema: { id: ref, title: z.string().optional(), due: date.optional(), clear_due: z.boolean().optional() },
  },
  tool(async (a: { id: string; title?: string; due?: string; clear_due?: boolean }) =>
    gtd.edit(a.id, { title: a.title, due: a.clear_due ? null : a.due }),
  ),
);

server.registerTool(
  "delete_task",
  {
    description: "Permanently delete a task. Only when the user asks to delete; use complete_task for finished work.",
    inputSchema: { id: ref },
    annotations: { destructiveHint: true },
  },
  tool(async ({ id }: { id: string }) => gtd.remove(id)),
);

server.registerTool(
  "get_today",
  {
    description: "Today's picked tasks (the daily top 3) plus anything due today or overdue.",
    inputSchema: {},
    annotations: { readOnlyHint: true },
  },
  tool(async () => gtd.today()),
);

server.registerTool(
  "pick_today",
  {
    description:
      "Pick tasks to focus on today. Aim for at most 3; if the result has a warning, tell the user and suggest which to drop.",
    inputSchema: { ids: z.array(ref).min(1) },
  },
  tool(async ({ ids }: { ids: string[] }) => gtd.pickToday(ids)),
);

server.registerTool(
  "unpick_today",
  {
    description: "Remove tasks from today's picks. With no ids, clears all of today's picks.",
    inputSchema: { ids: z.array(ref).optional() },
  },
  tool(async ({ ids }: { ids?: string[] }) => ({ unpicked: await gtd.unpickToday(ids) })),
);

server.registerTool(
  "weekly_review",
  {
    description:
      "Get everything needed for a weekly review: inbox, waiting (oldest first), overdue, due this week, stale next actions, someday.",
    inputSchema: {},
    annotations: { readOnlyHint: true },
  },
  tool(async () => gtd.review()),
);

server.registerPrompt(
  "weekly_review",
  { description: "Walk me through my weekly review, one section at a time." },
  () => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text:
            "Run my weekly review. Call weekly_review, then go through it one section at a time and wait for my answer before moving on:\n" +
            "1. Inbox: for each item, ask me whether it's a next action, waiting, scheduled (with a date), someday, or delete — then make the change.\n" +
            "2. Waiting: list the oldest first and ask which ones I need to chase.\n" +
            "3. Overdue: ask do / reschedule / drop for each.\n" +
            "4. Due this week: just show me.\n" +
            "5. Stale next actions: ask keep / someday / delete.\n" +
            "6. Finish by suggesting my top 3 for tomorrow and pick them if I agree.\n" +
            "Keep each message short.",
        },
      },
    ],
  }),
);

server.registerPrompt(
  "plan_today",
  { description: "Help me pick my top 3 for today." },
  () => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text:
            "Call get_today and list_tasks (list: next). Suggest the 3 tasks that would make today a win, with one line each on why, " +
            "including anything overdue. When I confirm, call pick_today.",
        },
      },
    ],
  }),
);

await server.connect(new StdioServerTransport());
