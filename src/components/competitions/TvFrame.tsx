import type { ReactNode } from "react";
import Clock from "@/components/booking/Clock";

/**
 * Full-screen frame for the clubhouse TV pages: a club-coloured band with logo, name, date and clock, then a light
 * canvas. Sizes use vh so the same page reads from across the room on any screen size.
 */
export default function TvFrame({
  club,
  date,
  children,
}: {
  club: { name: string; brand_color: string; logo: string | null; timezone: string };
  date: string;
  children: ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-canvas text-ink"
      style={{ ["--brand" as string]: club.brand_color }}
    >
      <header className="flex shrink-0 items-center gap-[2vh] bg-brand px-[4vh] py-[2.2vh] text-white">
        {club.logo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`${club.logo}/logo-512.png`} alt="" className="size-[9vh] shrink-0 rounded-[1.6vh] ring-2 ring-white/25" />
        )}
        <div className="min-w-0">
          <div className="truncate text-[4.4vh] leading-tight font-semibold tracking-tight">{club.name}</div>
          <div className="text-[2.4vh] text-white/75">{date}</div>
        </div>
        <div className="ml-auto text-[7vh] leading-none font-semibold tracking-tight tabular-nums">
          <Clock timeZone={club.timezone} />
        </div>
      </header>
      <main className="flex min-h-0 flex-1 flex-col p-[3vh]">{children}</main>
    </div>
  );
}

/** Quiet empty state for a TV panel: faded logo and one line. */
export function TvEmpty({ logo, text }: { logo: string | null; text: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-[3vh] text-center">
      {logo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`${logo}/logo-512.png`} alt="" className="size-[16vh] rounded-[3vh] opacity-15 grayscale" />
      )}
      <p className="text-[3.4vh] text-muted">{text}</p>
    </div>
  );
}

/** Small "Live" marker with a pulsing dot. */
export function LiveTag({ label = "Live" }: { label?: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-[1vh] rounded-full bg-brand-soft px-[1.6vh] py-[0.6vh] text-[2vh] font-semibold text-brand">
      <span className="relative flex size-[1.4vh]">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand opacity-60" />
        <span className="relative inline-flex size-full rounded-full bg-brand" />
      </span>
      {label}
    </span>
  );
}
