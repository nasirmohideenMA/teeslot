"use client";

import Link from "@/components/ui/Link";
import { useEffect, useState } from "react";
import PlaySetup, { HandicapForm, HandicapLine, type SetupProps } from "./PlaySetup";
import PauseExit from "./PauseExit";
import { usePause } from "@/lib/pause";
import { rememberedHole } from "@/lib/use-hole-track";
import { signOut } from "@/lib/actions";

/**
 * Play: one big button that opens the course map on the hole the player is on, with distances from where they
 * stand. Keeping score is a choice below it, never a must. For members who only see Play this is the whole app.
 */
export default function PlayHome({
  slug,
  memberId,
  today,
  name,
  greeting,
  hole,
  active,
  canPlay,
  canScore,
  lean,
  guest,
  saved,
  bagSet,
  startOpen,
  setup,
}: {
  slug: string;
  memberId: string;
  today: string;
  /** First name, and "Good morning" by the club's clock. */
  name: string;
  greeting: string;
  /** The hole Play opens when the phone hasn't had the player on one today: the round's next, the booking's start, the first. */
  hole: number;
  /** The group's round being scored, if any. */
  active: { next: number; thru: number; groupId: string } | null;
  /** The course has a map; the club has a scorecard. */
  canPlay: boolean;
  canScore: boolean;
  /** This person only sees Play (so signing out is here). */
  lean: boolean;
  guest: boolean;
  /** Just finished a round. */
  saved: boolean;
  /** They have set up My bag (otherwise the map uses a typical bag for their handicap). */
  bagSet: boolean;
  /** Opened to keep score (from the hole map). */
  startOpen: boolean;
  setup: Omit<SetupProps, "startAt" | "onBack">;
}) {
  const [scoring, setScoring] = useState((startOpen && !active) || (!canPlay && canScore && !active));
  const [editHcp, setEditHcp] = useState(false);
  const { paused, resume } = usePause(active?.groupId);
  // The hole this phone last had the player on today: Play carries on from there.
  const [mine, setMine] = useState<number | null>(null);
  useEffect(() => setMine(rememberedHole(slug, memberId, today)), [slug, memberId, today]);
  const go = mine ?? active?.next ?? hole;

  if (scoring && canScore) return <PlaySetup {...setup} startAt={mine} onBack={canPlay ? () => setScoring(false) : undefined} />;

  const eyebrow = paused ? "Round paused" : active ? "Keeping score" : mine ? "Carry on" : "On the course";
  const sub = paused
    ? `Resume at hole ${go}. GPS and the round clock are off.`
    : active
      ? `Hole ${go}${active.thru ? ` · ${active.thru} ${active.thru === 1 ? "hole" : "holes"} scored` : ""}`
      : mine
        ? `Hole ${go}, from where you stand`
        : "Every hole, with distances from where you stand";

  return (
    <div className="space-y-5" data-testid="play-home">
      <header className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] font-medium text-muted">{greeting}</p>
          <h1 className="truncate text-[1.875rem] leading-tight">{name}</h1>
        </div>
        {!editHcp && (guest || setup.handicap.club != null) && <HandicapLine handicap={setup.handicap} editable={guest} onEdit={() => setEditHcp(true)} />}
      </header>
      {editHcp && <HandicapForm slug={slug} handicap={setup.handicap} onDone={() => setEditHcp(false)} />}
      {saved && (
        <p className="note-ok py-2.5 text-[15px] font-medium" data-testid="round-saved">
          Round saved.{guest ? " Casual round: it doesn't count for handicaps." : ""}
        </p>
      )}

      {canPlay ? (
        <Link
          href={`/${slug}/course/${go}?on=1`}
          onClick={paused ? resume : undefined}
          className="play-hero card-hero relative flex min-h-[19rem] flex-col items-center justify-center overflow-hidden rounded-[2rem] px-6 py-8 text-center active:scale-[0.99]"
          data-testid="play-go"
        >
          <HeroArt />
          <span className="eyebrow relative text-white/75">{eyebrow}</span>
          <span className="play-pulse relative mt-4 flex size-28 items-center justify-center rounded-full bg-white text-brand shadow-[0_14px_40px_-10px_rgb(0_0_0/0.55)]" aria-hidden>
            <svg viewBox="0 0 24 24" className="ml-1.5 size-14 fill-current">
              <path d="M8 5.2v13.6a.8.8 0 0 0 1.22.68l10.9-6.8a.8.8 0 0 0 0-1.36L9.22 4.52A.8.8 0 0 0 8 5.2z" />
            </svg>
          </span>
          <span className="relative mt-4 text-[3.25rem] leading-none font-extrabold tracking-tight">{paused ? "Resume" : "Play"}</span>
          <span className="relative mt-2.5 max-w-[17rem] text-lg leading-snug text-white/90" data-testid="play-sub">{sub}</span>
        </Link>
      ) : (
        <p className="card p-6 text-center text-muted">The course map isn&apos;t ready yet.</p>
      )}

      {active && !paused && <PauseExit slug={slug} groupId={active.groupId} />}

      <div className="list">
        {canScore && (
          <button type="button" className="row" onClick={() => setScoring(true)} data-testid="keep-score">
            <RowIcon>
              <rect x="4" y="4.5" width="16" height="15" rx="2.5" />
              <path d="M4 9.5h16M4 14.5h16M9.5 4.5v15M14.5 4.5v15" />
            </RowIcon>
            <span className="min-w-0">
              <span className="block text-[17px] font-semibold">{active ? "Start a new round" : "Keep score"}</span>
              <span className="block text-sm text-muted">{active ? "Leaves the round you are scoring now" : "If you want to. For you or your group"}</span>
            </span>
            <Chev />
          </button>
        )}
        <Link href={`/${slug}/bag`} className="row" data-testid="my-bag">
          <RowIcon>
            <path d="M8 8.5V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2.5" />
            <rect x="6" y="8.5" width="12" height="11.5" rx="2.5" />
            <path d="M6 13h12" />
          </RowIcon>
          <span className="min-w-0">
            <span className="block text-[17px] font-semibold">My bag</span>
            <span className="block text-sm text-muted">{bagSet ? "Your clubs and how far each goes" : "Typical clubs for your handicap. Make it yours"}</span>
          </span>
          <Chev />
        </Link>
      </div>

      {lean && !guest && (
        <form action={signOut.bind(null, slug)} className="pt-1 text-center">
          <button className="min-h-11 px-4 text-sm font-medium text-muted" data-testid="sign-out">Sign out</button>
        </form>
      )}
    </div>
  );
}

function RowIcon({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand" aria-hidden>
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </span>
  );
}

const Chev = () => (
  <svg viewBox="0 0 24 24" className="chev size-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M9 5l7 7-7 7" />
  </svg>
);

/** A quiet drawing behind the Play button: a fairway running up to a green and its flag. */
function HeroArt() {
  return (
    <svg viewBox="0 0 360 320" className="pointer-events-none absolute inset-0 size-full" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <path d="M-20 330C40 250 70 200 150 170s150-50 190-120c14-24 30-40 50-50v400z" fill="rgb(255 255 255 / 0.06)" />
      <path d="M60 330c30-70 70-110 140-135s110-50 140-105" fill="none" stroke="rgb(255 255 255 / 0.10)" strokeWidth="46" strokeLinecap="round" />
      <ellipse cx="318" cy="62" rx="46" ry="20" fill="rgb(255 255 255 / 0.13)" />
      <path d="M318 62V18" stroke="rgb(255 255 255 / 0.55)" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M318 18l20 7-20 8z" fill="rgb(255 255 255 / 0.6)" />
      <circle cx="52" cy="262" r="26" fill="rgb(255 255 255 / 0.05)" />
      <circle cx="96" cy="296" r="14" fill="rgb(255 255 255 / 0.05)" />
    </svg>
  );
}
