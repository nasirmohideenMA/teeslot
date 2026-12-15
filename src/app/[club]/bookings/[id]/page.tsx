import Icon from "@/components/ui/Icon";
import Link from "@/components/ui/Link";
import { notFound } from "next/navigation";
import { clubMembers, getBooking, isStaff, requireMember } from "@/lib/data";
import { canMemberCancel, guestFeeFor, minutesUntil, refundsGuestFee } from "@/lib/rules";
import { formatDate, formatTime } from "@/lib/time";
import ManageBooking from "@/components/ManageBooking";
import DropOut from "@/components/booking/DropOut";

export default async function BookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ club: string; id: string }>;
  searchParams: Promise<{ new?: string }>;
}) {
  const { club: slug, id } = await params;
  const isNew = (await searchParams).new === "1";
  const { club, member, now } = await requireMember(slug);
  const b = await getBooking(club.id, id);
  const staff = isStaff(member);
  if (!b || (!staff && !b.players.some((p) => p.member_id === member.id) && b.booked_by !== member.id)) notFound();

  const owner = b.booked_by === member.id || staff;
  const upcoming = minutesUntil(now, b.play_date, b.tee_time) > 0 && b.status !== "cancelled";
  const canCancel = upcoming && (staff || (owner && canMemberCancel(club.rules, now, b.play_date, b.tee_time)));
  const fee = guestFeeFor(club.rules, b.play_date);
  const guests = b.players.filter((p) => p.is_guest);

  const shareText = [
    `Tee time booked at ${club.name}`,
    `${formatDate(b.play_date, "long")}, ${formatTime(b.tee_time)}, hole ${b.start_tee} start`,
    `Players: ${b.players.map((p) => p.name).join(", ")}`,
  ].join("\n");

  return (
    <div className="mx-auto max-w-lg">
      <Link href={`/${slug}`} className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-ink"><Icon name="back" className="size-4" />Home</Link>
      {isNew && (
        <p className="mt-3 rounded-lg bg-brand-soft p-3 text-brand-dark">You&apos;re booked. See you on the tee!</p>
      )}
      {b.status === "cancelled" && (
        <p className="mt-3 rounded-lg bg-sunken/60 p-3">This booking was cancelled{b.cancel_reason ? `: ${b.cancel_reason}` : ""}.</p>
      )}

      <div className="card mt-3 p-4">
        <div className="text-sm text-muted">{formatDate(b.play_date, "long")}</div>
        <div className="text-2xl font-semibold">{formatTime(b.tee_time)}</div>
        <div className="text-sm text-muted">
          Starting at hole {b.start_tee} · {b.holes} holes
          {b.buggies ? ` · ${b.buggies} ${b.buggies === 1 ? "buggy" : "buggies"}` : ""}
          {b.caddies ? ` · ${b.caddies} ${b.caddies === 1 ? "caddie" : "caddies"}` : ""}
        </div>
        <ul className="mt-3 space-y-1 border-t border-line/70 pt-3">
          {b.players.map((p) => (
            <li key={p.id} className="flex justify-between">
              <span>{p.name}</span>
              <span className="text-sm text-muted">{p.is_guest ? "Guest" : "Member"}</span>
            </li>
          ))}
        </ul>
        {guests.length > 0 && fee > 0 && owner && (
          <p className="mt-3 text-sm text-muted">
            Guest fees: ₹{(guests.length * fee).toLocaleString("en-IN")} + GST, added to{" "}
            {b.booked_by === member.id ? "your club account" : `${b.booked_by_name}'s club account`}.
          </p>
        )}
      </div>

      {upcoming && (
        <a
          href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
          target="_blank"
          rel="noreferrer"
          className="btn-quiet mt-3 w-full"
        >
          Share on WhatsApp
        </a>
      )}

      {upcoming && !owner && b.players.some((p) => p.member_id === member.id) && (
        <DropOut slug={slug} bookingId={b.id} booker={b.booked_by_name} />
      )}

      {upcoming && owner && (
        <ManageBooking
          slug={slug}
          bookingId={b.id}
          players={b.players.map((p) => ({ id: p.id, name: p.name, locked: p.member_id === b.booked_by, guest: p.is_guest }))}
          members={(await clubMembers(club.id)).map((m) => ({ id: m.id, name: m.name, category: m.category }))}
          exclude={b.players.map((p) => p.member_id).filter((x): x is string => !!x)}
          maxPlayers={club.rules.maxPlayers}
          maxGuests={staff ? club.rules.maxPlayers : club.rules.maxGuests}
          guestFee={fee}
          canCancel={canCancel}
          guestFeeKept={fee > 0 && !refundsGuestFee(club.rules, now, b.play_date, b.tee_time, staff)}
          cutoffHours={club.rules.cancelCutoffHours}
          deskPhone={club.desk_phone}
        />
      )}
    </div>
  );
}
