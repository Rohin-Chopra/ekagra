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
