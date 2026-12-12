import Link from "next/link";
import { requirePermission } from "@/lib/data";
import EventForm from "@/components/events/EventForm";

export default async function NewEvent({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  await requirePermission(slug, "events");
  return (
    <div className="mx-auto max-w-lg">
      <Link href={`/${slug}/events`} className="text-sm text-neutral-600">← Events</Link>
      <h1 className="mt-2 text-xl font-semibold">New event</h1>
      <EventForm
        slug={slug}
        id={null}
        v={{ title: "", description: "", date: "", start: "18:00", end: "", venue: "", capacity: 0, priceMember: 0, priceFamily: 0, priceGuest: 0, rsvpBy: "" }}
      />
    </div>
  );
}
