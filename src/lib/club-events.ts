// Club events (festivals, family days, AGM): prices, places and deadlines. Pure functions only.

export type EventPrices = { price_member: number; price_family: number; price_guest: number }; // paise per person

/** What one reply costs before GST: the member, each family member and each guest. */
export function rsvpAmount(e: EventPrices, familyCount: number, guestCount: number): number {
  return e.price_member + familyCount * e.price_family + guestCount * e.price_guest;
}

/** Members can reply or cancel up to and including the reply-by day. */
export const repliesOpen = (rsvpBy: string, today: string) => today <= rsvpBy;

/** Places still free (Infinity when the event has no limit). */
export function placesLeft(capacity: number, taken: number): number {
  return capacity > 0 ? Math.max(0, capacity - taken) : Infinity;
}

export type RsvpCheck = {
  status: "open" | "cancelled";
  eventDate: string;
  rsvpBy: string;
  today: string;
  capacity: number;
  taken: number; // people already going, not counting this reply
  people: number;
  staff?: boolean; // staff can add people after the deadline and over the limit
};

export function checkRsvp(c: RsvpCheck): string | null {
  if (c.status !== "open") return "This event has been cancelled.";
  if (c.eventDate < c.today) return "This event is over.";
  if (!c.staff && !repliesOpen(c.rsvpBy, c.today)) return "Replies for this event have closed. Please call the club office.";
  const left = placesLeft(c.capacity, c.taken);
  if (!c.staff && c.people > left)
    return left === 0 ? "Sorry, this event is full." : `Sorry, only ${left} ${left === 1 ? "place is" : "places are"} left.`;
  return null;
}

/** "Anil, Priya Rao,  " -> ["Anil", "Priya Rao"] (one name per line or comma). */
export function parseGuestNames(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((s) => s.trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .slice(0, 20);
}

export function csvRow(cells: unknown[]): string {
  return cells.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",");
}
