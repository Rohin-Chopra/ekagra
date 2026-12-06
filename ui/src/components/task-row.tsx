import { CalendarIcon, CheckIcon, EllipsisIcon, PencilIcon, StarIcon, Trash2Icon } from "lucide-react";
import { DueDialog, DuePicker } from "@/components/due-picker";
import { useEffect, useRef, useState } from "react";
import { ListIcon } from "@/components/list-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { LISTS, SHORT, type List, type Task, dueLabel, shortDate } from "@/lib/api";
import { cn } from "cn";

/** Colours @person, +project and #tag inside a title. */
export function TaskTitle({ title }: { title: string }) {
  return (
    <>
      {title.split(/(\s+)/).map((part, i) => {
        if (!/^[#+@][\w.-]+$/.test(part)) return part;
        const cls = { "@": "text-tok-person", "+": "text-tok-proj", "#": "text-tok-tag" }[part[0]];
        return (
          <span key={i} className={cn("font-medium", cls)}>
            {part}
          </span>
        );
      })}
    </>
  );
}

export interface RowActions {
  toggleDone: (t: Task) => void;
  toggleToday: (t: Task) => void;
  move: (t: Task, list: List, due?: string) => void;
  setDue: (t: Task, due: string | null) => void;
  save: (t: Task, patch: { title?: string; due?: string | null }) => void;
  remove: (t: Task) => void;
  select?: (t: Task) => void;
  startEdit?: (t: Task) => void;
  stopEdit?: () => void;
}

export function TaskRow({
  task: t,
  today,
  compact,
  selected,
  editing,
  actions,
}: {
  task: Task;
  today: string;
  compact?: boolean;
  selected?: boolean;
  editing?: boolean;
  actions: RowActions;
}) {
  const picked = t.today === today;
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (selected && !editing) ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [selected, editing]);

  const due = t.due && !t.done ? dueLabel(today, t.due) : null;
  const waited = t.bucket === "waiting" ? (t.ageDays ?? 0) : 0;

  return (
    <li
      ref={ref}
      data-id={t.id}
      onClick={(e) => {
        if (!compact && !(e.target as HTMLElement).closest("button,input,[role=menu]")) actions.select?.(t);
      }}
      onDoubleClick={(e) => {
        if (!t.done && !(e.target as HTMLElement).closest("button,input")) actions.startEdit?.(t);
      }}
      className={cn("group flex items-start gap-3 px-4 py-3 transition-colors", !compact && "hover:bg-muted/50", selected && "md:bg-muted/70")}
    >
      {/* A larger invisible hit area around the checkbox for touch. */}
      <label className="-m-2.5 flex cursor-pointer p-2.5">
        <Checkbox
          checked={t.done}
          onCheckedChange={() => actions.toggleDone(t)}
          aria-label={t.done ? "Mark not done" : "Mark as done"}
          className="mt-0.5 size-[18px] rounded-full"
        />
      </label>

      <div className="min-w-0 flex-1">
        {editing ? (
          <Editor task={t} actions={actions} />
        ) : (
          <>
            <p className={cn("text-[15px] leading-snug break-words sm:text-sm", t.done && "text-muted-foreground line-through")}>
              <TaskTitle title={t.title} />
            </p>
            {(due || waited > 0 || (t.done && t.completed) || compact) && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {due && (
                  <Badge
                    variant="outline"
                    className={cn(
                      "font-normal text-muted-foreground",
                      due.tone === "danger" && "border-destructive/30 bg-destructive/10 text-destructive",
                      due.tone === "warn" && "border-warn/30 bg-warn/10 text-warn",
                    )}
                  >
                    {due.text}
                  </Badge>
                )}
                {waited > 0 && (
                  <Badge variant="outline" className={cn("font-normal text-muted-foreground", waited >= 7 && "border-warn/30 bg-warn/10 text-warn")}>
                    Waiting {waited}d
                  </Badge>
                )}
                {t.done && t.completed && (
                  <Badge variant="outline" className="font-normal text-muted-foreground">
                    Done {shortDate(t.completed)}
                  </Badge>
                )}
                {compact && (
                  <Badge variant="secondary" className="gap-1 font-normal text-muted-foreground">
                    <ListIcon list={t.bucket} className="size-3" />
                    {SHORT[t.bucket]}
                  </Badge>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {!editing && (
        <div className="-my-1.5 -mr-2 flex flex-none items-center">
          {!t.done && (
            <Button
              variant="ghost"
              size="icon"
              aria-pressed={picked}
              aria-label={picked ? "Remove from today" : "Focus on this today"}
              title={picked ? "Remove from today" : "Focus on this today"}
              onClick={() => actions.toggleToday(t)}
              className={cn(
                "size-9 text-muted-foreground hover:text-star",
                picked ? "text-star" : "sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100",
                selected && "sm:opacity-100",
              )}
            >
              <StarIcon className={cn("size-[18px]", picked && "fill-current")} />
            </Button>
          )}
          <RowMenu task={t} actions={actions} />
        </div>
      )}
    </li>
  );
}

function RowMenu({ task: t, actions }: { task: Task; actions: RowActions }) {
  // "due": change the due date. "schedule": moving to Scheduled needs a date first.
  const [dialog, setDialog] = useState<"due" | "schedule" | null>(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Task actions" title="Move, reschedule, edit or delete" className="size-9 text-muted-foreground">
            <EllipsisIcon className="size-[18px]" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Move to</DropdownMenuLabel>
          {LISTS.map((l) => (
            <DropdownMenuItem
              key={l}
              disabled={l === t.bucket}
              onSelect={() => (l === "scheduled" && !t.due ? setDialog("schedule") : actions.move(t, l))}
            >
              <ListIcon list={l} />
              {SHORT[l]}
              {l === "scheduled" && !t.due && l !== t.bucket && <span className="ml-auto text-xs text-muted-foreground">pick date</span>}
              {l === t.bucket && <CheckIcon className="ml-auto" />}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          {!t.done && (
            <DropdownMenuItem onSelect={() => setDialog("due")}>
              <CalendarIcon />
              {t.due ? "Change due date" : "Add due date"}
            </DropdownMenuItem>
          )}
          {!t.done && (
            <DropdownMenuItem onSelect={() => actions.startEdit?.(t)}>
              <PencilIcon />
              Edit
            </DropdownMenuItem>
          )}
          <DropdownMenuItem variant="destructive" onSelect={() => actions.remove(t)}>
            <Trash2Icon />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DueDialog
        open={dialog !== null}
        onOpenChange={(o) => !o && setDialog(null)}
        value={t.due}
        title={dialog === "schedule" ? "Schedule for when?" : "Due date"}
        description={
          dialog === "schedule"
            ? "Scheduled tasks wait until their date, then show up in Today."
            : "Shows up in Today when it's due, and turns red if it's overdue."
        }
        onPick={(d) => {
          if (dialog === "schedule") {
            if (d) actions.move(t, "scheduled", d);
          } else actions.setDue(t, d);
        }}
      />
    </>
  );
}

function Editor({ task: t, actions }: { task: Task; actions: RowActions }) {
  const [title, setTitle] = useState(t.title);
  const [due, setDue] = useState(t.due ?? "");
  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    titleRef.current?.focus();
    titleRef.current?.select();
  }, []);

  const save = () => {
    const patch: { title?: string; due?: string | null } = {};
    if (title.trim() !== t.title) patch.title = title;
    if (due.trim() !== (t.due ?? "")) patch.due = due.trim() === "" ? null : due.trim();
    if (Object.keys(patch).length) actions.save(t, patch);
    else actions.stopEdit?.();
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      save();
    }
    if (e.key === "Escape") {
      e.preventDefault();
      actions.stopEdit?.();
    }
  };

  return (
    <div className="space-y-2">
      <Input ref={titleRef} value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={keys} aria-label="Title" />
      <div className="flex flex-wrap items-center gap-2">
        <DuePicker value={due || undefined} onChange={(d) => setDue(d ?? "")} className="h-8" />
        <Button size="sm" onClick={save}>
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={() => actions.stopEdit?.()}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
