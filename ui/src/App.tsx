import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CircleHelpIcon, PlusIcon } from "lucide-react";
import { DuePicker, prettyDate } from "@/components/due-picker";
import { ListIcon } from "@/components/list-icon";
import { TaskRow, type RowActions } from "@/components/task-row";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Separator } from "@/components/ui/separator";
import { Welcome } from "@/components/welcome";
import { DESC, EMPTY, LISTS, NAMES, type List, type Review, type State, type Task, type View, api, longDate, tasks } from "@/lib/api";
import { cn } from "cn";

const WELCOMED = "ekagra-welcomed";
const welcomed = () => {
  try {
    return localStorage.getItem(WELCOMED) === "1";
  } catch {
    return false;
  }
};
const markWelcomed = () => {
  try {
    localStorage.setItem(WELCOMED, "1");
  } catch {
    /* private mode */
  }
};

export default function App() {
  const [state, setState] = useState<State | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [mode, setMode] = useState<"welcome" | "app" | null>(null);
  const [view, setView] = useState<View>("inbox");
  const [sel, setSel] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [live, setLive] = useState(true);
  const [help, setHelp] = useState(false);
  const addRef = useRef<HTMLInputElement>(null);

  // Refs so event listeners always see the latest values without re-subscribing.
  const viewRef = useRef(view);
  viewRef.current = view;
  const editingRef = useRef(editing);
  editingRef.current = editing;

  const load = useCallback(async () => {
    try {
      const s = await api<State>("GET", "/api/state");
      setState(s);
      if (viewRef.current === "review") setReview(await api<Review>("GET", "/api/review"));
      setMode((m) => m ?? (Object.values(s.counts).reduce((a, b) => a + b, 0) === 0 && !welcomed() ? "welcome" : "app"));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }, []);

  const act = useCallback(
    async (fn: () => Promise<unknown>) => {
      try {
        await fn();
      } catch (e) {
        toast.error((e as Error).message);
      }
      await load();
    },
    [load],
  );

  // Live updates: the server pings whenever the markdown files change (CLI, agent or your editor).
  useEffect(() => {
    load();
    const es = new EventSource("/api/events");
    es.onopen = () => {
      setLive(true);
      load();
    };
    es.onmessage = () => {
      if (!editingRef.current) load();
    };
    es.onerror = () => setLive(false);
    const onFocus = () => {
      if (!editingRef.current) load();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      es.close();
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  useEffect(() => {
    document.title = (state?.counts.inbox ? `(${state.counts.inbox}) ` : "") + "ekagra";
  }, [state?.counts.inbox]);

  const go = useCallback(
    (v: View) => {
      setView(v);
      setSel(0);
      setEditing(null);
      if (v === "review") {
        setReview(null);
        viewRef.current = v;
        load();
      }
    },
    [load],
  );

  const items: Task[] = state && view !== "review" ? state.lists[view] : [];
  const selIndex = Math.max(0, Math.min(sel, items.length - 1));
  const selected = items[selIndex];

  const actions: RowActions = {
    toggleDone: (t) =>
      act(async () => {
        if (t.done) return tasks.move(t.id, "next");
        await tasks.complete(t.id);
        // A mis-tap on a phone shouldn't make a task vanish silently.
        toast.success(`Done: ${t.title}`, { action: {
            label: "Undo",
            onClick: () =>
              act(async () => {
                await tasks.move(t.id, t.bucket);
                if (t.today === state?.date) await tasks.pick(t.id); // completing clears the ☆
              }),
          },
        });
      }),
    toggleToday: (t) =>
      act(async () => {
        if (t.today === state?.date) return tasks.unpick(t.id);
        const r = await tasks.pick(t.id);
        if (r.warning) toast.warning(r.warning);
      }),
    move: (t, list, due) =>
      act(async () => {
        if (due) await tasks.edit(t.id, { due });
        await tasks.move(t.id, list);
        const back = () =>
          act(async () => {
            await tasks.move(t.id, t.bucket);
            if (due) await tasks.edit(t.id, { due: t.due ?? null });
          });
        toast(`Moved to ${NAMES[list]}`, { description: t.title, action: { label: "Undo", onClick: back } });
      }),
    setDue: (t, due) =>
      act(async () => {
        await tasks.edit(t.id, { due });
        toast(due ? `Due ${prettyDate(due)}` : "Due date removed", { description: t.title });
      }),
    save: (t, patch) => {
      setEditing(null);
      act(() => tasks.edit(t.id, patch));
    },
    remove: (t) => {
      setEditing(null);
      act(async () => {
        await tasks.remove(t.id);
        toast(`Deleted “${t.title}”`, {
          action: { label: "Undo", onClick: () => act(() => tasks.add(t.title, t.bucket, t.due)) },
        });
      });
    },
    select: (t) => setSel(items.findIndex((x) => x.id === t.id)),
    startEdit: (t) => setEditing(t.id),
    stopEdit: () => setEditing(null),
  };

  // Keyboard shortcuts (shown in the ? dialog).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target.closest?.("input,textarea,select,[role=combobox],[role=listbox]");
      if (e.key === "Escape" && typing && target.blur) return target.blur();
      if (typing || e.metaKey || e.ctrlKey || e.altKey || !state || mode !== "app" || help || editing) return;
      const t = selected;
      const digit = /^Digit([1-6])$/.exec(e.code);
      if (digit && e.shiftKey) {
        if (t) {
          e.preventDefault();
          actions.move(t, LISTS[Number(digit[1]) - 1]);
        }
        return;
      }
      if (digit) {
        e.preventDefault();
        return go(LISTS[Number(digit[1]) - 1]);
      }
      switch (e.key) {
        case "n":
        case "/":
          if (view !== "review" && view !== "done") {
            e.preventDefault();
            addRef.current?.focus();
          }
          break;
        case "j":
        case "ArrowDown":
          e.preventDefault();
          setSel(Math.min(selIndex + 1, items.length - 1));
          break;
        case "k":
        case "ArrowUp":
          e.preventDefault();
          setSel(Math.max(selIndex - 1, 0));
          break;
        case "x":
          if (t) actions.toggleDone(t);
          break;
        case "t":
          if (t && !t.done) actions.toggleToday(t);
          break;
        case "e":
        case "Enter":
          if (t && !t.done) {
            e.preventDefault();
            setEditing(t.id);
          }
          break;
        case "Backspace":
        case "Delete":
          if (t) {
            e.preventDefault();
            actions.remove(t);
          }
          break;
        case "r":
          go("review");
          break;
        case "?":
          setHelp(true);
          break;
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  if (!state || !mode) return null;

  if (mode === "welcome") {
    return (
      <Welcome
        dir={state.dir}
        onDone={(added) => {
          markWelcomed();
          go("inbox");
          setMode("app");
          load();
          if (added) toast.success(`Added ${added} ${added === 1 ? "task" : "tasks"} to your Inbox. Next: move each one to the list where it belongs.`);
        }}
      />
    );
  }

  const count = view === "done" ? `Last ${items.length}` : view !== "review" && items.length ? `${items.length} ${items.length === 1 ? "task" : "tasks"}` : "";

  return (
    <div className="min-h-svh md:grid md:grid-cols-[232px_minmax(0,1fr)]">
      <Sidebar state={state} view={view} live={live} go={go} onHelp={() => setHelp(true)} onWelcome={() => setMode("welcome")} />
      <MobileHeader state={state} view={view} live={live} go={go} onWelcome={() => setMode("welcome")} />

      <main className="mx-auto w-full max-w-3xl min-w-0 px-4 pt-4 pb-24 sm:px-8 sm:pt-8">
        <TodayCard state={state} editing={editing} actions={actions} />

        <div className="mt-8 mb-1 flex items-center justify-between gap-4">
          <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
            <ListIcon list={view} className="size-5 text-muted-foreground" />
            {NAMES[view]}
          </h1>
          {count && <span className="text-sm text-muted-foreground tabular-nums">{count}</span>}
        </div>
        <p className="mb-4 max-w-[62ch] text-sm leading-relaxed text-muted-foreground">{DESC[view]}</p>

        {view !== "review" && view !== "done" && <AddForm list={view} inputRef={addRef} onAdded={load} />}

        {view === "review" ? (
          <ReviewView review={review} date={state.date} actions={actions} />
        ) : items.length ? (
          <Card className="gap-0 overflow-hidden py-0">
            <ul className="divide-y">
              {items.map((t, i) => (
                <TaskRow key={t.id} task={t} today={state.date} selected={i === selIndex} editing={editing === t.id} actions={actions} />
              ))}
            </ul>
          </Card>
        ) : (
          <EmptyState view={view} />
        )}
      </main>

      <ShortcutsDialog open={help} onOpenChange={setHelp} />
    </div>
  );
}

function EmptyState({ view }: { view: View }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-10 text-center">
      <ListIcon list={view} className="size-6 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">{EMPTY[view as List]}</p>
    </div>
  );
}

interface NavProps {
  state: State;
  view: View;
  live: boolean;
  go: (v: View) => void;
  onWelcome: () => void;
}

function LiveDot({ live }: { live: boolean }) {
  return (
    <span
      className={cn("size-2 rounded-full", live ? "bg-tok-person" : "bg-destructive")}
      title={live ? "Live: updates as soon as your files change" : "Disconnected. Is ekagra ui still running?"}
    />
  );
}

const ORDER: View[] = [...LISTS, "review"];

function Sidebar({ state, view, live, go, onHelp, onWelcome }: NavProps & { onHelp: () => void }) {
  const item = (v: View) => {
    const n = v === "review" || v === "done" ? 0 : state.counts[v];
    return (
      <Button
        key={v}
        variant="ghost"
        title={DESC[v]}
        aria-current={view === v ? "page" : undefined}
        onClick={() => go(v)}
        className={cn("h-9 w-full justify-start gap-2.5 px-2.5 font-normal text-muted-foreground", view === v && "bg-accent font-medium text-foreground")}
      >
        <ListIcon list={v} />
        <span className="flex-1 text-left">{NAMES[v]}</span>
        {v === "review" ? (
          <Kbd>r</Kbd>
        ) : n ? (
          <Badge variant="secondary" className="h-5 min-w-5 rounded-full px-1.5 tabular-nums">
            {n}
          </Badge>
        ) : null}
      </Button>
    );
  };
  return (
    <aside className="sticky top-0 hidden h-[calc(100svh-var(--demo-bar,0px))] flex-col border-r bg-sidebar p-3 md:flex">
      <div className="mb-4 flex items-center gap-2 px-2.5 pt-2 font-semibold tracking-tight" title="एकाग्र: one-pointed focus">
        <LiveDot live={live} />
        ekagra
      </div>
      <nav className="flex flex-col gap-0.5">
        {LISTS.map(item)}
        <Separator className="my-2" />
        {item("review")}
      </nav>
      <div className="mt-auto flex flex-col gap-0.5">
        <Button variant="ghost" size="sm" onClick={onHelp} className="justify-start gap-2.5 px-2.5 font-normal text-muted-foreground">
          <CircleHelpIcon />
          Keyboard shortcuts
          <Kbd className="ml-auto">?</Kbd>
        </Button>
        <Button variant="ghost" size="sm" onClick={onWelcome} className="justify-start gap-2.5 px-2.5 font-normal text-muted-foreground">
          <PlusIcon />
          Getting started
        </Button>
      </div>
    </aside>
  );
}

/** Phones and narrow windows: a sticky header with swipeable list chips. */
function MobileHeader({ state, view, live, go, onWelcome }: NavProps) {
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Block body on purpose: scrollIntoView returns a Promise in newer browsers, and an effect must not return one.
    active.current?.scrollIntoView?.({ inline: "center", block: "nearest" });
  }, [view]);
  return (
    <header className="sticky top-0 z-20 border-b bg-background/85 backdrop-blur-md md:hidden">
      <div className="flex h-12 items-center justify-between px-4">
        <div className="flex items-center gap-2 font-semibold tracking-tight">
          <LiveDot live={live} />
          ekagra
        </div>
        <Button variant="ghost" size="sm" onClick={onWelcome} className="-mr-2 text-muted-foreground">
          Help
        </Button>
      </div>
      <nav className="flex gap-2 overflow-x-auto px-4 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {ORDER.map((v) => {
          const n = v === "review" || v === "done" ? 0 : state.counts[v];
          const on = view === v;
          return (
            <button
              key={v}
              ref={on ? active : undefined}
              type="button"
              onClick={() => go(v)}
              aria-current={on ? "page" : undefined}
              className={cn(
                "flex h-9 flex-none items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors",
                on ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground active:bg-accent",
              )}
            >
              <ListIcon list={v} className="size-4" />
              {NAMES[v]}
              {n > 0 && <span className={cn("tabular-nums", on ? "opacity-70" : "text-muted-foreground/70")}>{n}</span>}
            </button>
          );
        })}
      </nav>
    </header>
  );
}

function TodayCard({ state, editing, actions }: { state: State; editing: string | null; actions: RowActions }) {
  const T = state.today;
  const empty = !T.picked.length && !T.due.length;
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="flex flex-row items-baseline justify-between gap-4 px-4 pt-4 pb-2">
        <CardTitle className="text-base">Today</CardTitle>
        <CardDescription>{longDate(state.date)}</CardDescription>
      </CardHeader>
      {T.picked.length > T.limit && (
        <div className="mx-4 mb-2 rounded-md bg-warn/10 px-3 py-2 text-sm text-warn">
          {T.picked.length} picked. Keep it to {T.limit} so they actually get done.
        </div>
      )}
      {empty ? (
        <p className="px-4 pb-4 text-sm leading-relaxed text-muted-foreground">
          Your focus for today. Tap the ☆ on up to {T.limit} tasks that would make today a win. Anything due shows up here too.
        </p>
      ) : (
        <>
          {T.picked.length ? (
            <ul className="divide-y">
              {T.picked.map((t) => (
                <TaskRow key={t.id} task={t} today={state.date} compact editing={editing === t.id} actions={actions} />
              ))}
            </ul>
          ) : (
            <p className="px-4 pb-3 text-sm text-muted-foreground">Tap the ☆ on up to {T.limit} tasks to focus on today.</p>
          )}
          {T.due.length > 0 && (
            <>
              <p className="border-t bg-muted/40 px-4 py-1.5 text-xs font-medium text-muted-foreground">Due or overdue</p>
              <ul className="divide-y">
                {T.due.map((t) => (
                  <TaskRow key={t.id} task={t} today={state.date} compact editing={editing === t.id} actions={actions} />
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </Card>
  );
}

function AddForm({ list, inputRef, onAdded }: { list: List; inputRef: React.RefObject<HTMLInputElement | null>; onAdded: () => void }) {
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [err, setErr] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErr("Type a task first.");
      inputRef.current?.focus();
      return;
    }
    if (list === "scheduled" && !due) {
      setErr("Scheduled tasks need a date. Pick one with the Due date button.");
      return;
    }
    try {
      await tasks.add(title.trim(), list, due.trim());
      setTitle("");
      setDue("");
      setErr("");
      onAdded();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <form onSubmit={submit} autoComplete="off" className="mb-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          ref={inputRef}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setErr("");
          }}
          placeholder={list === "waiting" ? "Quote from @builder" : "Call @sam about +launch #phone"}
          aria-label="New task"
          enterKeyHint="done"
          className="h-10 min-w-0 flex-1 text-base sm:h-9 sm:text-sm"
        />
        <div className="flex gap-2">
          <DuePicker
            value={due || undefined}
            onChange={(d) => {
              setDue(d ?? "");
              setErr("");
            }}
            className="h-10 min-w-0 flex-1 sm:h-9 sm:w-36 sm:flex-none"
          />
          <Button type="submit" className="h-10 sm:h-9">
            <PlusIcon />
            Add task
          </Button>
        </div>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
        <span className="text-tok-person">@person</span> who it involves · <span className="text-tok-proj">+project</span> to group it ·{" "}
        <span className="text-tok-tag">#tag</span> anything else
      </p>
      {err && (
        <p role="alert" className="mt-1 text-sm text-destructive">
          {err}
        </p>
      )}
    </form>
  );
}

function ReviewView({ review, date, actions }: { review: Review | null; date: string; actions: RowActions }) {
  if (!review) return <p className="py-4 text-sm text-muted-foreground">Loading…</p>;
  const sections: [string, string, Task[], string][] = [
    ["Empty the inbox", "For each task: move it to To do, Scheduled, Waiting or Someday, or delete it.", review.inbox, "Inbox is empty."],
    ["Waiting on others", "Oldest first. Send a nudge for anything that's taking too long.", review.waiting, "Not waiting on anyone."],
    ["Overdue", "Do it, give it a new date, or drop it.", review.overdue, "Nothing overdue."],
    ["Due in the next 7 days", "Anything to prepare for?", review.dueThisWeek, "A clear week."],
    ["Old to-dos", "On your To do list for 14+ days without moving. Still worth doing?", review.staleNext, "Nothing stale."],
    ["Someday", "Anything you're ready to move to To do?", review.someday, "No maybes parked."],
  ];
  return (
    <div className="space-y-4">
      {sections.map(([title, hint, list, empty], i) => (
        <Card key={title} className="gap-0 overflow-hidden py-0">
          <CardHeader className="gap-1 px-4 pt-4 pb-3">
            <CardTitle className="flex items-center gap-2.5 text-[15px]">
              <span className="grid size-6 place-items-center rounded-full bg-muted text-xs text-muted-foreground tabular-nums">{i + 1}</span>
              {title}
              {list.length > 0 && (
                <Badge variant="secondary" className="ml-auto rounded-full tabular-nums">
                  {list.length}
                </Badge>
              )}
            </CardTitle>
            <CardDescription>{hint}</CardDescription>
          </CardHeader>
          {list.length ? (
            <ul className="divide-y border-t">
              {list.map((t) => (
                <TaskRow key={t.id} task={t} today={date} actions={actions} />
              ))}
            </ul>
          ) : (
            <p className="border-t px-4 py-3 text-sm text-muted-foreground">{empty}</p>
          )}
        </Card>
      ))}
    </div>
  );
}

function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const rows: [React.ReactNode, string][] = [
    [<><Kbd>n</Kbd> <Kbd>/</Kbd></>, "New task"],
    [<><Kbd>j</Kbd> <Kbd>k</Kbd></>, "Move selection down / up"],
    [<Kbd>x</Kbd>, "Mark as done"],
    [<Kbd>t</Kbd>, "Focus on it today (☆)"],
    [<><Kbd>e</Kbd> <Kbd>Enter</Kbd></>, "Edit"],
    [<Kbd>Del</Kbd>, "Delete (you can undo)"],
    [<><Kbd>1</Kbd>–<Kbd>6</Kbd></>, "Switch list"],
    [<><Kbd>⇧</Kbd> + <Kbd>1</Kbd>–<Kbd>6</Kbd></>, "Move task to that list"],
    [<Kbd>r</Kbd>, "Weekly review"],
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Lists are numbered top to bottom: 1 is Inbox, 6 is Done.</DialogDescription>
        </DialogHeader>
        <table className="w-full text-sm">
          <tbody>
            {rows.map(([keys, label]) => (
              <tr key={label}>
                <td className="w-32 py-1.5">{keys}</td>
                <td className="py-1.5 text-muted-foreground">{label}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DialogContent>
    </Dialog>
  );
}
