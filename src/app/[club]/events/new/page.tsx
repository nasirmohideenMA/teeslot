import BackLink from "@/components/ui/BackLink";
import { requirePermission } from "@/lib/data";
import EventForm from "@/components/events/EventForm";

export default async function NewEvent({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  await requirePermission(slug, "events");
  return (
    <div className="mx-auto max-w-lg">
      <BackLink href={`/${slug}/events`} label="Events" />
      <h1>New event</h1>
      <EventForm
        slug={slug}
        id={null}
        v={{ title: "", description: "", date: "", start: "18:00", end: "", venue: "", capacity: 0, priceMember: 0, priceFamily: 0, priceGuest: 0, rsvpBy: "" }}
      />
    </div>
  );
}
