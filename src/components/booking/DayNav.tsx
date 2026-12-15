import Link from "@/components/ui/Link";
import Icon from "@/components/ui/Icon";
import DayPicker from "./DayPicker";

/**
 * Desk day switcher: ‹ Today › and a calendar button. `base` is the page link with the date left off the end, for the
 * calendar. Leave out `next` where later days cannot have anything yet.
 */
export default function DayNav({
  date,
  today,
  prev,
  next,
  todayHref,
  base,
}: {
  date: string;
  today: string;
  prev: string;
  next?: string;
  todayHref: string;
  base: string;
}) {
  const arrow = "flex w-11 items-center justify-center hover:bg-canvas";
  return (
    <div className="flex items-center gap-2">
      <nav
        className="flex h-11 items-stretch overflow-hidden rounded-[var(--radius-control)] border border-line-strong bg-white text-sm font-medium"
        aria-label="Day"
      >
        <Link className={arrow} href={prev} aria-label="Previous day">
          <Icon name="chevron" className="size-4 rotate-180" />
        </Link>
        <Link
          className={`flex items-center border-x border-line-strong px-4 hover:bg-canvas ${date === today ? "text-brand" : ""}`}
          href={todayHref}
          aria-current={date === today ? "date" : undefined}
        >
          Today
        </Link>
        {next ? (
          <Link className={arrow} href={next} aria-label="Next day">
            <Icon name="chevron" className="size-4" />
          </Link>
        ) : (
          <span className={`${arrow} text-faint`} aria-hidden>
            <Icon name="chevron" className="size-4" />
          </span>
        )}
      </nav>
      <DayPicker date={date} base={base} />
    </div>
  );
}
