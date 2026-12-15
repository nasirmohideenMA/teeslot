import Link from "@/components/ui/Link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/data";
import { getEvent } from "@/lib/events-data";
import EventForm from "@/components/events/EventForm";

export default async function EditEvent({ params }: { params: Promise<{ club: string; id: string }> }) {
  const { club: slug, id } = await params;
  const { club } = await requirePermission(slug, "events");
  const e = await getEvent(club.id, id);
  if (!e) notFound();
  return (
    <div className="mx-auto max-w-lg">
      <Link href={`/${slug}/events/${id}`} className="inline-flex min-h-11 items-center text-sm text-muted">← {e.title}</Link>
      <h1 className="mt-2">Change event</h1>
      <EventForm
        slug={slug}
        id={id}
        v={{
          title: e.title,
          description: e.description,
          date: e.event_date,
          start: e.start_time ?? "",
          end: e.end_time ?? "",
          venue: e.venue ?? "",
          capacity: e.capacity,
          priceMember: e.price_member / 100,
          priceFamily: e.price_family / 100,
          priceGuest: e.price_guest / 100,
          rsvpBy: e.rsvp_by,
        }}
      />
    </div>
  );
}
