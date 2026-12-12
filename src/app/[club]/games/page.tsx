import Link from "next/link";
import { requireMember } from "@/lib/data";
import { bookedGames, openGames, partnerSuggestions } from "@/lib/games-data";
import { formatIndex } from "@/lib/handicap";
import { fromMinutes } from "@/lib/rules";
import { formatDate, formatTime } from "@/lib/time";
import Fold from "@/components/ui/Fold";
import { GameButton, PostGameForm } from "@/components/games/GameForms";

export default async function GamesPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member, now } = await requireMember(slug);
  const [games, partners] = await Promise.all([openGames(club.id, now.date), partnerSuggestions(club.id, member.id, now.date)]);
  const booked = await bookedGames(club.id, games);
  const max = club.rules.maxPlayers;

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div>
        <h1>Find a game</h1>
      </div>

      <section>
        <ul className="mt-2 space-y-3">
          {games.map((g) => {
            const inIt = g.players.some((p) => p.id === member.id);
            const full = g.players.length >= max;
            const b = booked.get(g.id);
            return (
              <li key={g.id} className={`card p-4 ${inIt ? "border-brand" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium">{formatDate(g.play_date, "long")}</div>
                    <div className="text-sm text-neutral-600">
                      {formatTime(g.from_time)} to {formatTime(g.to_time)} · {g.holes} holes
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${full ? "bg-neutral-100 text-neutral-600" : "bg-green-50 text-green-800"}`}>
                    {full ? "Full" : `${max - g.players.length} ${max - g.players.length === 1 ? "place" : "places"} left`}
                  </span>
                </div>
                {g.note && <p className="mt-2 text-sm">{g.note}</p>}
                <p className="mt-2 text-sm text-neutral-600">
                  {g.players.map((p) => (p.id === member.id ? "You" : p.name)).join(", ")}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {!inIt && !full && <GameButton slug={slug} postId={g.id} kind="join" />}
                  {inIt && b && (
                    <Link href={`/${slug}/bookings/${b.id}`} className="text-sm font-medium text-green-800 underline">
                      Booked for {formatTime(b.tee_time)}
                    </Link>
                  )}
                  {inIt && full && !b && (
                    <Link href={`/${slug}/games/${g.id}/book`} className="btn py-1.5 text-sm">Book this tee time</Link>
                  )}
                  {inIt && <GameButton slug={slug} postId={g.id} kind={g.member_id === member.id ? "close" : "leave"} />}
                </div>
              </li>
            );
          })}
          {!games.length && <li className="muted px-1">No open games right now.</li>}
        </ul>
      </section>

      <Fold title="Post a game" open={!games.length}>
        <PostGameForm slug={slug} today={now.date} />
      </Fold>

      <Fold title="Suggested partners">
        <ul className="-mx-4 divide-y divide-line border-t border-line">
          {partners.list.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <div className="min-w-0">
                <div className="font-medium">{p.name}</div>
                <div className="text-neutral-500">
                  {p.index != null ? `Handicap ${formatIndex(p.index)}` : "No handicap yet"}
                  {p.usualMinutes != null ? ` · usually ${formatTime(fromMinutes(Math.round(p.usualMinutes / 10) * 10))}` : ""}
                </div>
              </div>
              {p.phone && (
                <a
                  className="shrink-0 text-green-700 underline"
                  target="_blank"
                  rel="noreferrer"
                  href={`https://wa.me/91${p.phone}?text=${encodeURIComponent(`Hi ${p.name.split(" ")[0]}, fancy a game at ${club.name}? – ${member.name}`)}`}
                >
                  Invite
                </a>
              )}
            </li>
          ))}
          {!partners.list.length && (
            <li className="px-4 py-3 text-sm text-muted">Shown after you play a few rounds.</li>
          )}
        </ul>
      </Fold>
    </div>
  );
}
