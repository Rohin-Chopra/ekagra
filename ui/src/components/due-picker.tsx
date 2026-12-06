import { addDays, format, nextMonday, nextSaturday, parseISO } from "date-fns";
import { CalendarIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "cn";

/** Local calendar date as YYYY-MM-DD, the format the API and the markdown files use. */
export const toYmd = (d: Date) => format(d, "yyyy-MM-dd");
const fromYmd = (s: string) => parseISO(s);

/** "Today", "Tomorrow", "Fri 12 Dec" or "12 Dec 2027". */
export function prettyDate(ymd: string, today = new Date()): string {
  const d = fromYmd(ymd);
  const t = toYmd(today);
  if (ymd === t) return "Today";
  if (ymd === toYmd(addDays(today, 1))) return "Tomorrow";
  return format(d, d.getFullYear() === today.getFullYear() ? "EEE d MMM" : "d MMM yyyy");
}

function quickPicks(today: Date) {
  return [
    { label: "Today", date: today },
    { label: "Tomorrow", date: addDays(today, 1) },
    { label: "This weekend", date: today.getDay() === 6 || today.getDay() === 0 ? today : nextSaturday(today) },
    { label: "Next week", date: nextMonday(today) },
  ];
}

/** Quick picks + a month calendar + "No due date". Shared by the popover and the dialog. */
function DateChooser({ value, onChange }: { value?: string; onChange: (ymd: string | null) => void }) {
  const today = new Date();
  return (
    <div className="flex flex-col">
      <div className="grid grid-cols-2 gap-1.5 p-3 pb-0">
        {quickPicks(today).map((q) => (
          <Button
            key={q.label}
            type="button"
            variant="outline"
            size="sm"
            className={cn("justify-between font-normal", value === toYmd(q.date) && "border-primary")}
            onClick={() => onChange(toYmd(q.date))}
          >
            {q.label}
            <span className="text-xs text-muted-foreground">{format(q.date, "EEE")}</span>
          </Button>
        ))}
      </div>
      <Calendar
        mode="single"
        selected={value ? fromYmd(value) : undefined}
        defaultMonth={value ? fromYmd(value) : today}
        onSelect={(d) => d && onChange(toYmd(d))}
        weekStartsOn={1}
        className="mx-auto"
      />
      {value && (
        <div className="border-t p-2">
          <Button type="button" variant="ghost" size="sm" className="w-full text-muted-foreground" onClick={() => onChange(null)}>
            <XIcon />
            No due date
          </Button>
        </div>
      )}
    </div>
  );
}

/** A button that shows the chosen date and opens a calendar. Used in the add form and the editor. */
export function DuePicker({ value, onChange, className }: { value?: string; onChange: (ymd: string | undefined) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label={value ? `Due ${prettyDate(value)}. Change due date` : "Add a due date"}
          className={cn("justify-start gap-2 font-normal", !value && "text-muted-foreground", className)}
        >
          <CalendarIcon />
          {value ? prettyDate(value) : "Due date"}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="end" collisionPadding={12}>
        <DateChooser
          value={value}
          onChange={(d) => {
            onChange(d ?? undefined);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** A dialog version, opened from a task's ⋯ menu (popovers can't anchor to a closed menu). */
export function DueDialog({
  open,
  title,
  description,
  value,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  title: string;
  description: string;
  value?: string;
  onOpenChange: (o: boolean) => void;
  onPick: (ymd: string | null) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 p-0 sm:max-w-[330px]">
        <DialogHeader className="p-4 pb-1">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DateChooser
          value={value}
          onChange={(d) => {
            onPick(d);
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
