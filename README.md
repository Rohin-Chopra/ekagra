# ekagra

> **एकाग्र** *(ekāgra)*: Sanskrit for **one-pointed focus**. Arjun saw only the bird's eye, and nothing else. That's the goal here: everything else written down and out of your head, so only the next thing remains.

**Everything written down. One thing in focus.** Your tasks are plain markdown files in a folder you own. You drive them from the terminal, and your coding agent (Claude Code, Cursor, anything that speaks MCP) drives them in plain English.

```
you:    "hey Claude, add a task to chase Alex about the launch copy by Friday"
claude: → add_task { title: "Chase @alex about +launch copy", due: "fri" }
        Added to inbox: k3f9a2  Chase @alex about +launch copy (due 2026-12-11)
```

- **Local-first.** Six markdown files in `~/.ekagra`. No account, no cloud, no lock-in. Open them in any editor.
- **Agent-native.** A built-in MCP server with 10 tools and 2 guided prompts (`weekly_review` and `plan_today`).
- **An opinionated method.** Inspired by David Allen's *Getting Things Done*®: capture to the inbox, clarify into lists, pick a daily top 3, and run a weekly review. The tool nudges you when you pick more than 3 for today.
- **Git-friendly.** Optionally auto-commits every change, which gives you full history.

**[Try the live demo →](https://ekagra.rohinchopra.com/demo/)** It runs the real core in your browser on sample data.

## Install

```bash
npm install -g ekagra      # gives you `ekagra` (alias `ek`) and `ekagra-mcp`
ekagra init                       # creates ~/.ekagra  (add --git for history)
```

Requires Node 20+. (Not on npm yet. Until then: clone, `npm i && npm run build && npm link`.)

## The lists

| List | What goes in it |
|---|---|
| `inbox` | New tasks land here first. Add without thinking, sort later. |
| `next` | Shown as **To do** in the web UI. Things you can start right now: "Email Sam the draft", not "Project X". |
| `waiting` | Someone else has the ball. Put `@person` in the title. |
| `scheduled` | Not until a set date. Shows up in Today when due. |
| `someday` | Ideas and maybes you're not committing to yet. |
| `done` | Finished. |

## CLI

```bash
ekagra add "Book dentist #phone"              # → inbox
ekagra add "Pay rego" -d fri -l scheduled     # dates: YYYY-MM-DD, today, tomorrow, +3d, +2w, fri
ekagra ls                                     # all open tasks, grouped
ekagra ls next --tag phone                    # filter: --tag --project --person --search
ekagra next k3f                               # move to next (ids accept a unique prefix…)
ekagra waiting "dentist"                      # …or a unique title fragment
ekagra today k3f 9xa q2m                      # pick today's top 3
ekagra today                                  # picked + due/overdue
ekagra done k3f
ekagra edit k3f --title "…" --due +2d         # or --no-due
ekagra review                                 # weekly review, section by section
ekagra --json ls                              # every command supports --json
```

## Web UI

```bash
ekagra ui            # opens http://127.0.0.1:4321
```

The first time you open it with an empty task folder, a short welcome screen lets you brain-dump everything into your inbox, explains the daily routine, and shows how to connect your agent. You can reopen it from **Getting started** in the sidebar.

After that it's a fast, keyboard-first view of the same files. It updates live whenever the CLI, an agent or your editor changes a task.

| Key | Action |
|---|---|
| `n` / `/` | New task |
| `j` `k` | Move selection |
| `x` | Complete |
| `t` | Pick for today |
| `e` / `Enter` | Edit inline (title + due) |
| `Del` | Delete, with undo |
| `1`–`6` | Switch list |
| `⇧1`–`⇧6` | Move the selected task to that list |
| `r` | Weekly review |

It has no dependencies, no build step and no external requests. It binds to `127.0.0.1` only and rejects foreign `Host`/`Origin` headers and non-JSON writes, so other websites you visit can't touch your tasks.

## Use it from Claude Code / Cursor

**Claude Code**

```bash
claude mcp add ekagra -- ekagra-mcp
```

**Cursor**: add this to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "ekagra": { "command": "ekagra-mcp" }
  }
}
```

**Any MCP client**: run `ekagra-mcp` over stdio. Set `EKAGRA_DIR` to use a different folder.

Then just talk:

- "add a task to update the changelog before release"
- "what should I focus on today?" (uses the `plan_today` prompt)
- "move the passport one to waiting on @mum"
- "let's do my weekly review" (uses the `weekly_review` prompt, which goes one section at a time)
- "I finished the README task"

### Tools

| Tool | Does |
|---|---|
| `add_task` | Capture (defaults to inbox) |
| `list_tasks` | Filter by list, tag, project, person, text |
| `move_task` | Clarify / re-file |
| `complete_task` | Mark done |
| `edit_task` | Change title / due, or clear due |
| `delete_task` | Permanent delete (marked destructive) |
| `get_today` | Today's picks + due/overdue |
| `pick_today` / `unpick_today` | Manage the daily top 3 |
| `weekly_review` | Inbox, waiting (oldest first), overdue, due this week, stale (14+ days), someday |

## File format

One task is one checkbox line. The tool reads and writes this format, and so can you:

```markdown
# Next Actions

Any notes you write up here are kept.

- [ ] Call @alex about +launch #phone due:2026-12-11 today:2026-12-07 created:2026-12-06 id:lppwtu
```

- `#tag`, `+project` and `@person` stay inline in the title.
- `id:`, `due:`, `today:`, `created:` and `done:` are metadata.
- Lines you add by hand get an `id` the next time the tool reads the file.
- Files are written atomically, and every operation holds a lockfile, so the CLI, MCP server and UI can all run at once safely.

## Git history

```bash
ekagra init --git
export EKAGRA_GIT_COMMIT=1   # every change becomes a commit, e.g. "ekagra move to done: k3f9a2"
```

## Docs

- [Hosting options](docs/hosting.md): syncing your tasks, where to host the site, and reaching your tasks remotely without exposing them
- [Integrations](docs/integrations.md): GitHub, Linear and others. What works today through your agent, and what's worth building
- [Site infrastructure](infra/README.md): the Pulumi stack behind ekagra.rohinchopra.com

## Development

```bash
npm install
npm test          # vitest
npm run build     # → dist/
npm run dev -- ls # run the CLI from source
npm run build:site # landing page + demo → site/dist
```

The code is split into three layers. Contributions should keep logic in the core:

- `src/core/`: task format, storage and all task logic (`Ekagra` class). There's no I/O beyond the store.
- `src/cli.ts`: a thin wrapper around the core.
- `src/mcp.ts`: a thin wrapper around the core.
- `src/core/api.ts`: the web UI's JSON API as a pure function, shared by the local server and the browser demo.
- `src/server.ts` + `ui/`: the web UI (React + Tailwind + shadcn/ui, built by Vite into one self-contained HTML file and embedded into the CLI at build time). Run `ekagra ui --no-open` and `npm run dev:ui` to work on it with hot reload.
- `site/`: landing page and demo entry. `infra/`: Pulumi stack for hosting them.

The CLI and MCP server must behave identically, and keeping both as thin wrappers is how that's guaranteed.

## Roadmap ideas

- Recurring tasks (`every:mon`)
- `ekagra import github` / `ekagra import linear` (see [integrations](docs/integrations.md))
- `ekagra capture` that pulls `TODO:` comments from a repo into the inbox
- File watching so external edits sync live
- Contexts (`@home`, `@computer`) as a first-class filter
- A tiny TUI

## Inspiration

The workflow (capture, clarify, next actions, waiting for, someday/maybe and a weekly review) comes from David Allen's book [*Getting Things Done*](https://gettingthingsdone.com/books/). If this tool clicks for you, read the book. It explains the *why* far better than any app can.

GTD® and Getting Things Done® are registered trademarks of the David Allen Company. ekagra is an independent project, not affiliated with or endorsed by the David Allen Company.

## License

MIT
