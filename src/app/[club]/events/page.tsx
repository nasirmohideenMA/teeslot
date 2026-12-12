import Link from "next/link";
import { requireMember } from "@/lib/data";
import { can } from "@/lib/permissions";
import { myEventIds, pastEvents, upcomingEvents, type ClubEvent } from "@/lib/events-data";
import { placesLeft } from "@/lib/club-events";
import { formatMoney } from "@/lib/billing";
import { formatDate, formatTime } from "@/lib/time";

export default async function EventsPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member, now } = await requireMember(slug);
  const staff = can(member, "events");
  const [events, mine, past] = await Promise.all([
    upcomingEvents(club.id, now.date, staff),
    myEventIds(club.id, member.id),
    staff ? pastEvents(club.id, now.date, 5) : Promise.resolve([] as ClubEvent[]),
  ]);

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Events</h1>
          <p className="text-sm text-neutral-600">
            <Link href={`/${slug}/leagues`} className="underline">Order of merit and interclub matches</Link>
          </p>
        </div>
        {staff && <Link href={`/${slug}/events/new`} className="btn">New event</Link>}
      </div>

      <ul className="mt-4 space-y-3">
        {events.map((e) => (
          <EventCard key={e.id} slug={slug} e={e} going={mine.has(e.id)} today={now.date} />
        ))}
        {!events.length && <li className="card p-4 text-neutral-600">No events coming up. Check back soon.</li>}
      </ul>

      {past.length > 0 && (
        <>
          <h2 className="mt-8 font-semibold">Past events</h2>
          <ul className="card mt-2 divide-y divide-neutral-100">
            {past.map((e) => (
              <li key={e.id}>
                <Link href={`/${slug}/events/${e.id}`} className="flex justify-between gap-2 p-3 text-sm">
                  <span>{e.title}</span>
                  <span className="text-neutral-500">{formatDate(e.event_date)} · {e.taken} came</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function EventCard({ slug, e, going, today }: { slug: string; e: ClubEvent; going: boolean; today: string }) {
  const left = placesLeft(e.capacity, e.taken);
  return (
    <li>
      <Link href={`/${slug}/events/${e.id}`} className="card block p-4 hover:border-brand">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm text-neutral-500">
              {formatDate(e.event_date, "long")}, {formatTime(e.start_time)}
            </div>
            <div className="text-lg font-semibold">{e.title}</div>
            {e.venue && <div className="text-sm text-neutral-600">{e.venue}</div>}
          </div>
          {e.status === "cancelled" ? (
            <span className="shrink-0 rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600">Cancelled</span>
          ) : going ? (
            <span className="shrink-0 rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-800">You&apos;re going</span>
          ) : null}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-3 text-sm text-neutral-600">
          <span>{e.price_member ? `${formatMoney(e.price_member)} per member` : "Free for members"}</span>
          {e.capacity > 0 && <span>{left === 0 ? "Full" : `${left} places left`}</span>}
          {e.status === "open" && <span>{today <= e.rsvp_by ? `Reply by ${formatDate(e.rsvp_by)}` : "Replies closed"}</span>}
        </div>
      </Link>
    </li>
  );
}
