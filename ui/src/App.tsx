import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { TaskRow, type RowActions } from "@/components/task-row";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
    toggleDone: (t) => act(() => (t.done ? tasks.move(t.id, "next") : tasks.complete(t.id))),
    toggleToday: (t) =>
      act(async () => {
        if (t.today === state?.date) return tasks.unpick(t.id);
        const r = await tasks.pick(t.id);
        if (r.warning) toast.warning(r.warning);
      }),
    move: (t, list) => act(() => tasks.move(t.id, list)),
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

  return (
    <div className="mx-auto grid max-w-5xl gap-5 px-4 pt-5 pb-20 sm:px-7 sm:pt-9 md:grid-cols-[192px_minmax(0,1fr)] md:gap-10">
      <Sidebar state={state} view={view} live={live} go={go} onHelp={() => setHelp(true)} onWelcome={() => setMode("welcome")} />

      <main className="min-w-0">
        <TodayCard state={state} actions={actions} />

        <div className="mb-1 flex items-baseline justify-between gap-4">
          <h1 className="text-xl font-semibold tracking-tight">{NAMES[view]}</h1>
          <span className="text-sm text-muted-foreground tabular-nums">
            {view === "done" ? `Last ${items.length}` : view !== "review" && items.length ? `${items.length} ${items.length === 1 ? "task" : "tasks"}` : ""}
          </span>
        </div>
        <p className="mb-4 max-w-[60ch] text-sm text-muted-foreground">{DESC[view]}</p>

        {view !== "review" && view !== "done" && <AddForm list={view} inputRef={addRef} onAdded={load} />}

        {view === "review" ? (
          <ReviewView review={review} date={state.date} actions={actions} />
        ) : items.length ? (
          <ul className="mt-2">
            {items.map((t, i) => (
              <TaskRow key={t.id} task={t} today={state.date} selected={i === selIndex} editing={editing === t.id} actions={actions} />
            ))}
          </ul>
        ) : (
          <p className="py-4 text-sm text-muted-foreground">{EMPTY[view]}</p>
        )}
      </main>

      <ShortcutsDialog open={help} onOpenChange={setHelp} />
    </div>
  );
}

function Sidebar({
  state,
  view,
  live,
  go,
  onHelp,
  onWelcome,
}: {
  state: State;
  view: View;
  live: boolean;
  go: (v: View) => void;
  onHelp: () => void;
  onWelcome: () => void;
}) {
  const item = (v: View, count: React.ReactNode) => (
    <Button
      key={v}
      variant="ghost"
      size="sm"
      title={DESC[v]}
      aria-current={view === v ? "page" : undefined}
      onClick={() => go(v)}
      className={cn(
        "justify-between gap-3 font-normal text-muted-foreground md:w-full",
        view === v && "bg-accent font-medium text-foreground",
      )}
    >
      <span>{NAMES[v]}</span>
      <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
    </Button>
  );

  return (
    <aside className="md:sticky md:top-9 md:self-start">
      <div className="mb-4 flex items-center gap-2 px-1 font-semibold md:mb-5 md:px-3" title="एकाग्र: one-pointed focus">
        <span
          className={cn("size-1.5 rounded-full", live ? "bg-tok-person" : "bg-destructive")}
          title={live ? "Live" : "Disconnected. Is ekagra ui still running?"}
        />
        ekagra
      </div>
      <nav className="-mx-4 flex gap-1 overflow-x-auto px-4 md:mx-0 md:flex-col md:gap-0.5 md:px-0">
        {LISTS.map((l) => item(l, l === "done" ? "" : state.counts[l] || ""))}
        <Separator className="my-2 hidden md:block" />
        {item("review", <Kbd className="hidden md:inline-flex">r</Kbd>)}
      </nav>
      <div className="mt-6 hidden flex-col items-start gap-1.5 px-3 text-xs text-muted-foreground md:flex">
        <button type="button" onClick={onHelp} className="underline-offset-2 hover:text-foreground hover:underline">
          Keyboard shortcuts <Kbd className="ml-1">?</Kbd>
        </button>
        <button type="button" onClick={onWelcome} className="underline-offset-2 hover:text-foreground hover:underline">
          Getting started
        </button>
      </div>
    </aside>
  );
}

function TodayCard({ state, actions }: { state: State; actions: RowActions }) {
  const T = state.today;
  return (
    <Card className="mb-8 gap-0 px-4 pt-3.5 pb-1.5 shadow-none">
      <div className="mb-1 flex items-baseline justify-between gap-4">
        <h2 className="text-sm font-semibold text-muted-foreground">Today</h2>
        <span className="text-sm text-muted-foreground">{longDate(state.date)}</span>
      </div>
      {T.picked.length > T.limit && (
        <div className="my-1.5 rounded-md bg-warn/10 px-3 py-1.5 text-sm text-warn">
          {T.picked.length} picked. Keep it to {T.limit} so they actually get done.
        </div>
      )}
      {!T.picked.length && !T.due.length ? (
        <p className="pt-1 pb-2.5 text-sm text-muted-foreground">
          Your focus for today. Tap the ☆ on up to {T.limit} tasks that would make today a win. Anything due shows up here too.
        </p>
      ) : (
        <>
          {T.picked.length ? (
            <ul>
              {T.picked.map((t) => (
                <TaskRow key={t.id} task={t} today={state.date} compact actions={actions} />
              ))}
            </ul>
          ) : (
            <p className="pt-1 pb-2 text-sm text-muted-foreground">Tap the ☆ on up to {T.limit} tasks to focus on today.</p>
          )}
          {T.due.length > 0 && (
            <>
              <p className="mt-2.5 text-xs text-muted-foreground">Due or overdue</p>
              <ul>
                {T.due.map((t) => (
                  <TaskRow key={t.id} task={t} today={state.date} compact actions={actions} />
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
    <form onSubmit={submit} autoComplete="off" className="mb-1">
      <div className="flex gap-2">
        <Input
          ref={inputRef}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setErr("");
          }}
          placeholder={list === "waiting" ? "Quote from @builder" : "Call @sam about +launch #phone"}
          aria-label="New task"
          className="min-w-0 flex-1 bg-card"
        />
        <Input
          value={due}
          onChange={(e) => {
            setDue(e.target.value);
            setErr("");
          }}
          placeholder="Due date"
          aria-label="Due date (fri, +3d, 2026-12-20)"
          className="w-24 bg-card sm:w-28"
        />
        <Button type="submit" variant="outline">
          Add
        </Button>
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground">
        Optional: <span className="text-tok-person">@person</span> for who it involves, <span className="text-tok-proj">+project</span> to group it,{" "}
        <span className="text-tok-tag">#tag</span> for anything else. Due date: <code className="font-mono">fri</code>, <code className="font-mono">+3d</code>{" "}
        or <code className="font-mono">2026-12-20</code>.
      </p>
      <p role="alert" className="min-h-5 text-sm text-destructive">
        {err}
      </p>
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
    <div className="mt-2 space-y-7">
      {sections.map(([title, hint, list, empty], i) => (
        <section key={title}>
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-sm font-semibold">
              <span className="mr-2 text-muted-foreground tabular-nums">{i + 1}</span>
              {title}
            </h2>
            <span className="text-sm text-muted-foreground tabular-nums">{list.length || ""}</span>
          </div>
          <p className="mb-1.5 text-sm text-muted-foreground">{hint}</p>
          {list.length ? (
            <ul>
              {list.map((t) => (
                <TaskRow key={t.id} task={t} today={date} actions={actions} />
              ))}
            </ul>
          ) : (
            <p className="py-2 text-sm text-muted-foreground">{empty}</p>
          )}
        </section>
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
