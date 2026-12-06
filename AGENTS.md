# Notes for coding agents working on this repo

- All behaviour lives in `src/core/ekagra.ts`. `src/cli.ts` and `src/mcp.ts` must stay thin wrappers, so any new feature goes into `Ekagra` first and is then exposed in both.
- Don't change the on-disk line format without a migration. People edit these files by hand.
- Every write must go through `Ekagra.mutate` so it's serialised, written atomically and optionally git-committed.
- Dates are local calendar dates (`YYYY-MM-DD`). Inject a clock into `Ekagra` in tests and never rely on the real time.
- Run `npm test && npm run build` before finishing.

# Notes for agents *using* the MCP server

- Capture to `inbox` unless the user clearly says where a task belongs.
- Phrase titles as concrete next actions, verb first.
- Use `complete_task` for finished work. Only call `delete_task` when the user explicitly asks for a delete.
- If `pick_today` returns a warning, tell the user and suggest which tasks to drop.

# Web UI

- The UI lives in the `ui/` workspace: React + Tailwind v4 + shadcn/ui. Add components with `npx shadcn@latest add <name>` from inside `ui/`.
- It builds to a single self-contained `ui/dist/index.html`, which `npm run embed` inlines into `src/ui/page.ts`. Never load external files, fonts or CDNs: the local server's CSP only allows inline scripts and styles, and the app must work offline.
- The UI only talks to the JSON API in `src/core/api.ts`. The hosted demo answers the same routes in the browser, so keep the UI free of server-only assumptions.
