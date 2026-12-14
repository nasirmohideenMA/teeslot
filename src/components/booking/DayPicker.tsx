"use client";

import { useRouter } from "next/navigation";
import Icon from "@/components/ui/Icon";

/** Calendar button that jumps straight to the chosen day (no separate Go button). */
/** `base` is the link with the date left off the end, such as "/club/staff?date=". */
export default function DayPicker({ date, base }: { date: string; base: string }) {
  const router = useRouter();
  return (
    <label className="relative inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-control)] border border-line-strong bg-white text-ink hover:bg-canvas">
      <Icon name="calendar" className="size-5" />
      <span className="sr-only">Pick a day</span>
      <input
        type="date"
        defaultValue={date}
        className="absolute inset-0 cursor-pointer opacity-0"
        onChange={(e) => e.target.value && router.push(base + e.target.value)}
      />
    </label>
  );
}
