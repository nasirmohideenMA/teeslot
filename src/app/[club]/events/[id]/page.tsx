import Icon from "@/components/ui/Icon";
import Link from "@/components/ui/Link";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/data";
import { can } from "@/lib/permissions";
import { atTime, eventRsvps, familyOf, getEvent, myRsvp } from "@/lib/events-data";
import { placesLeft, repliesOpen } from "@/lib/club-events";
import { formatMoney } from "@/lib/billing";
import { accountOf, getAccount } from "@/lib/ledger";
import { razorpayEnabled } from "@/lib/razorpay";
import { formatDate, formatTime } from "@/lib/time";
import RsvpForm from "@/components/events/RsvpForm";
import { AnnounceButton, CancelEventButton, CancelRsvpButton } from "@/components/events/EventButtons";
import PayOnline from "@/components/billing/PayOnline";
import PrintButton from "@/components/billing/PrintButton";

export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ club: string; id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const { club: slug, id } = await params;
  const { created } = await searchParams;
  const { club, member, now } = await requireMember(slug);
  const e = await getEvent(club.id, id);
  if (!e) notFound();
  const staff = can(member, "events");
  const [mine, family, rsvps] = await Promise.all([
    myRsvp(e.id, member.id),
    familyOf(club.id, member),
    staff ? eventRsvps(e.id) : Promise.resolve([]),
  ]);
  const open = repliesOpen(e.rsvp_by, now.date) && e.status === "open" && e.event_date >= now.date;
  const left = placesLeft(e.capacity, e.taken);
  const online = razorpayEnabled();
  const balance = mine?.pay === "online" && online ? (await getAccount(club, accountOf(member), now.date)).status.balance : 0;
  const prices = [
    e.price_member && `${formatMoney(e.price_member)} per member`,
    e.price_family && `${formatMoney(e.price_family)} per family member`,
    e.price_guest && `${formatMoney(e.price_guest)} per guest`,
  ].filter(Boolean);

  return (
    <div className="mx-auto max-w-2xl">
      <Link href={`/${slug}/events`} className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-ink print:hidden"><Icon name="back" className="size-4" />Events</Link>
      {created && <p className="mt-3 rounded-lg bg-brand-soft p-3 text-sm text-brand-dark print:hidden">Event created. Members can see it under Events.</p>}
      {e.status === "cancelled" && <p className="mt-3 rounded-lg bg-sunken/60 p-3">This event has been cancelled.</p>}

      <div className="card mt-3 p-4">
        <div className="text-sm text-muted">
          {formatDate(e.event_date, "long")}{atTime(e)}
          {e.end_time ? ` to ${formatTime(e.end_time)}` : ""}
        </div>
        <h1 className="text-2xl font-semibold">{e.title}</h1>
        {e.venue && <div className="text-sm text-muted">{e.venue}</div>}
        {e.description && <p className="mt-3 whitespace-pre-line">{e.description}</p>}
        <div className="mt-3 space-y-0.5 border-t border-line/70 pt-3 text-sm text-muted">
          <div>{prices.length ? `${prices.join(" · ")}${club.billing.gstRate ? " (+ GST)" : ""}` : "Free"}</div>
          <div>
            {e.capacity > 0 ? `${e.taken} of ${e.capacity} places taken` : `${e.taken} going`} · Reply by {formatDate(e.rsvp_by, "long")}
          </div>
        </div>
      </div>

      <div className="print:hidden">
        {mine ? (
          <div className="card mt-4 space-y-3 p-4">
            <p className="font-medium text-brand-dark">
              {mine.member_id === member.id ? "You're going" : `You're going with ${mine.member_name}`}
            </p>
            <p className="text-sm text-muted">
              {[mine.member_name, ...mine.family.map((f) => f.name), ...mine.guests.map((g) => `${g} (guest)`)].join(", ")}
              {mine.charge_total ? ` · ${formatMoney(mine.charge_total)} ${mine.pay === "online" ? "" : "on your club bill"}` : ""}
            </p>
            {mine.pay === "online" && online && balance > 0 && mine.charge_total && (
              <PayOnline slug={slug} due={Math.min(mine.charge_total, balance)} feePct={club.billing.convenienceFeePct} />
            )}
            {mine.member_id === member.id &&
              (open ? (
                <CancelRsvpButton slug={slug} rsvpId={mine.id} />
              ) : (
                <p className="text-xs text-muted">The reply-by date has passed. To cancel, please call the club office.</p>
              ))}
          </div>
        ) : open ? (
          left === 0 ? (
            <p className="card mt-4 p-4 text-muted">Sorry, this event is full.</p>
          ) : (
            <RsvpForm
              slug={slug}
              eventId={e.id}
              family={family}
              prices={{ member: e.price_member, family: e.price_family, guest: e.price_guest }}
              gstRate={club.billing.gstRate}
              online={online}
              placesLeft={Number.isFinite(left) ? left : null}
            />
          )
        ) : (
          e.status === "open" && <p className="card mt-4 p-4 text-muted">Replies for this event have closed.</p>
        )}
      </div>

      {staff && (
        <section className="mt-8">
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <h2 className="mr-auto font-semibold">Who is coming ({e.taken})</h2>
            <a className="btn-quiet" href={`/${slug}/events/${e.id}/attendees`}>Download list (CSV)</a>
            <PrintButton />
            <Link className="btn-quiet" href={`/${slug}/events/${e.id}/edit`}>Change</Link>
          </div>
          <h2 className="hidden text-lg font-semibold print:block">Attendees: {e.taken}</h2>
          <div className="card mt-2 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-muted">
                <tr>
                  <th className="p-2">Member</th>
                  <th className="p-2">Family and guests</th>
                  <th className="p-2 text-right">People</th>
                  <th className="p-2 text-right">Amount</th>
                  <th className="p-2 print:hidden"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {rsvps.map((r) => (
                  <tr key={r.id}>
                    <td className="p-2">
                      <div className="font-medium">{r.member_name}</div>
                      <div className="text-xs text-muted">{r.phone}</div>
                    </td>
                    <td className="p-2">{[...r.family.map((f) => f.name), ...r.guests.map((g) => `${g} (guest)`)].join(", ") || "–"}</td>
                    <td className="p-2 text-right">{r.people}</td>
                    <td className="p-2 text-right">
                      {r.amount ? formatMoney(r.amount) : "–"}
                      <div className="text-xs text-muted">{r.pay === "online" ? "online" : "on bill"}</div>
                    </td>
                    <td className="p-2 text-right print:hidden">
                      <CancelRsvpButton slug={slug} rsvpId={r.id} label="Remove" />
                    </td>
                  </tr>
                ))}
                {!rsvps.length && (
                  <tr>
                    <td className="p-3 text-muted" colSpan={5}>No replies yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {e.status === "open" && (
            <div className="mt-4 flex flex-wrap items-start gap-2 print:hidden">
              <AnnounceButton slug={slug} eventId={e.id} />
              <CancelEventButton slug={slug} eventId={e.id} />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
