# Integrations: options and recommendation

**Short version:** don't build any integrations yet. Your coding agent already is the integration layer. Build one-way imports only once you're doing the same bridging by hand every week.

---

## Level 0: agent-bridged (works today, zero code)

Claude Code and Cursor can run several MCP servers at once. Connect ekagra next to the official GitHub and Linear MCP servers, and the agent moves work between them:

```text
> pull my open GitHub review requests into waiting, tagged #review
  github.search_pull_requests  review-requested:@me state:open
  ekagra.add_task  "Review +ekagra PR #41 from @sam #review"  list: waiting
  …

> I finished the Linear ticket about onboarding copy, close my task and comment on it
  ekagra.complete_task  "onboarding copy"
  linear.create_comment  ENG-212  "Done, copy updated."
```

| Pros | Cons |
|---|---|
| Nothing to build or maintain | Only runs when you ask |
| Works with any tool that has an MCP server (GitHub, Linear, Jira, Slack, Google Calendar, Notion…) | Results depend on the agent's judgement, so they're not exactly repeatable |
| You review each change as it happens | |

## Level 1: one-way import (build when Level 0 gets repetitive)

`ekagra import <source>` pulls items into your lists and never writes back.

```bash
ekagra import github     # assigned issues → inbox, review requests → waiting
ekagra import linear     # assigned issues in "Todo" / "In Progress" → next
```

Design:

- **A source key on the task line**, e.g. `src:gh:Rohin-Chopra/ekagra#41` or `src:linear:ENG-212`. This needs one new metadata key in `task.ts`.
- **Idempotent.** Re-running never duplicates anything, because tasks are matched on `src:`.
- **Your edits win.** After the first import, the title, list and due date are yours. The import only adds new items, and optionally marks tasks done when the upstream item closes.
- **Tokens stay out of the files.** Credentials come from env vars (`GITHUB_TOKEN`, `LINEAR_API_KEY`) or the `gh` CLI's existing login, and are never written to markdown.
- **A small interface**, so each source is about 100 lines:

```ts
interface Importer {
  name: string;                        // "github"
  fetch(): Promise<ImportedItem[]>;   // read-only API calls
}
interface ImportedItem {
  src: string;                         // "gh:owner/repo#41"
  title: string;
  list: Bucket;
  due?: string;
  closed: boolean;
}
```

Also expose it as an MCP tool (`import_from`) so the agent can run it too.

## Level 2: two-way sync (not recommended)

Completing a task would close the issue, and editing the title would rename the ticket. It sounds great, but:

- A conflict needs a resolution policy whenever both sides change.
- A personal to-do title ("Chase Sam about #41") isn't the issue title, and syncing it back would be wrong.
- Write scopes on work tools are a bigger security ask, and some workplaces won't allow them.

If you ever do it, limit it to one field: done ⇄ closed.

---

## Candidates

| Integration | What it would do | Approach | Priority |
|---|---|---|---|
| **GitHub** | Assigned issues → inbox, review requests → waiting | Level 1 (`gh` auth) | High, since most users are developers |
| **Linear** | Assigned issues → next | Level 1 (API key) | High |
| **Jira** | Same as Linear | Level 0 via the agent first. The API is heavier and setups vary a lot | Medium |
| **Calendar (Google / Outlook)** | Show `scheduled` tasks on your calendar | Read-only `.ics` feed served by `ekagra ui` | Medium. Cheap, and no auth needed |
| **Slack** | Save a message to inbox | Level 0 (Slack MCP), or a Slack shortcut posting to a local endpoint | Low |
| **Email** | Forward a message to inbox | Needs a hosted inbound address, which breaks local-first | Skip |
| **Apple Shortcuts / iOS** | Capture from your phone | Shortcut appends a line to `inbox.md` in iCloud. Hand-written lines get IDs automatically | Medium. Free, because the format already allows it |
| **Obsidian** | Tasks inside your notes vault | Point `EKAGRA_DIR` into the vault. Already works | Done |
| **Todoist / Things import** | One-time migration | `ekagra import todoist --file export.csv` | Low, but good for adoption |

## Recommended order

1. Write a "Use with GitHub and Linear MCP" section in the README (Level 0). This is an hour of docs for most of the value.
2. Add the `src:` metadata key and the `Importer` interface.
3. Build `ekagra import github`.
4. Build `ekagra import linear`.
5. Add the `.ics` calendar feed.
