import { CalendarClockIcon, CircleCheckBigIcon, HourglassIcon, InboxIcon, LightbulbIcon, ListTodoIcon, RefreshCwIcon, type LucideProps } from "lucide-react";
import type { View } from "@/lib/api";

const ICONS = {
  inbox: InboxIcon,
  next: ListTodoIcon,
  waiting: HourglassIcon,
  scheduled: CalendarClockIcon,
  someday: LightbulbIcon,
  done: CircleCheckBigIcon,
  review: RefreshCwIcon,
} as const;

export function ListIcon({ list, ...props }: { list: View } & LucideProps) {
  const Icon = ICONS[list];
  return <Icon aria-hidden {...props} />;
}
