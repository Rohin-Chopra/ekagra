import { CheckIcon, StarIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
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
          <span key={i} className={cls}>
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
  move: (t: Task, list: List) => void;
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

  return (
    <li
      ref={ref}
      data-id={t.id}
      onClick={(e) => {
        if (!compact && !(e.target as HTMLElement).closest("button,input,[role=combobox],[role=listbox]")) actions.select?.(t);
      }}
      onDoubleClick={(e) => {
        if (!t.done && !(e.target as HTMLElement).closest("button,input")) actions.startEdit?.(t);
      }}
      className={cn(
        "group relative -mx-2 flex items-start gap-3 rounded-lg px-2 py-2.5 transition-colors",
        "hover:bg-accent/70",
        selected && "bg-accent",
      )}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={t.done ? "Mark not done" : "Complete"}
            onClick={() => actions.toggleDone(t)}
            className={cn(
              "mt-0.5 grid size-[18px] flex-none place-items-center rounded-full border-[1.5px] border-muted-foreground/60 transition-colors",
              "hover:border-foreground",
              t.done && "border-muted-foreground bg-muted-foreground text-background",
            )}
          >
            {t.done && <CheckIcon className="size-3" strokeWidth={3} />}
          </button>
        </TooltipTrigger>
        <TooltipContent>{t.done ? "Bring it back" : "Mark as done"}</TooltipContent>
      </Tooltip>

      <div className="min-w-0 flex-1">
        {editing ? (
          <Editor task={t} actions={actions} />
        ) : (
          <>
            <div className={cn("break-words text-sm leading-relaxed", t.done && "text-muted-foreground line-through")}>
              <TaskTitle title={t.title} />
            </div>
            <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground empty:hidden">
              {due && <span className={cn(due.tone === "danger" && "text-destructive", due.tone === "warn" && "text-warn")}>{due.text}</span>}
              {t.bucket === "waiting" && (t.ageDays ?? 0) > 0 && (
                <span className={cn((t.ageDays ?? 0) >= 7 && "text-warn")}>Waiting {t.ageDays}d</span>
              )}
              {t.done && t.completed && <span>Done {shortDate(t.completed)}</span>}
              {compact && <span>{SHORT[t.bucket]}</span>}
              {!compact && (
                <span className="hidden font-mono text-[11px] group-hover:inline" title="Task ID, for the CLI">
                  {t.id}
                </span>
              )}
            </div>
          </>
        )}
      </div>

      {!t.done && !editing && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-pressed={picked}
              aria-label={picked ? "Remove from today" : "Focus on this today"}
              onClick={() => actions.toggleToday(t)}
              className={cn(
                "-my-1 text-muted-foreground hover:text-star",
                picked ? "text-star" : "opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100",
                selected && "sm:opacity-100",
              )}
            >
              <StarIcon className={cn("size-4", picked && "fill-current")} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{picked ? "Remove from today" : "Focus on this today"}</TooltipContent>
        </Tooltip>
      )}

      {!compact && !editing && (
        <Select value={t.bucket} onValueChange={(v) => actions.move(t, v as List)}>
          <SelectTrigger
            size="sm"
            aria-label="Move to another list"
            title="Move to another list"
            className={cn(
              "-my-1 h-7 w-[118px] flex-none text-xs",
              "opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 data-[state=open]:opacity-100",
              selected && "sm:opacity-100",
            )}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            {LISTS.map((l) => (
              <SelectItem key={l} value={l} className="text-xs">
                {SHORT[l]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </li>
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
      <Input ref={titleRef} value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={keys} aria-label="Title" className="h-8" />
      <div className="flex flex-wrap items-center gap-2">
        <Input value={due} onChange={(e) => setDue(e.target.value)} onKeyDown={keys} placeholder="No due date" aria-label="Due date" className="h-8 w-36" />
        <Button size="sm" onClick={save}>
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={() => actions.stopEdit?.()}>
          Cancel
        </Button>
        <Button size="sm" variant="ghost" className="ml-auto text-destructive hover:text-destructive" onClick={() => actions.remove(t)}>
          Delete
        </Button>
      </div>
    </div>
  );
}
