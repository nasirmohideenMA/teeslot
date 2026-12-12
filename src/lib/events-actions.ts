"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "./db";
import { requireMember, requirePermission } from "./data";
import { can } from "./permissions";
import { accountOf, addCharge, creditCharge } from "./ledger";
import { formatMoney, rupeesToPaise } from "./billing";
import { checkRsvp, parseGuestNames, repliesOpen, rsvpAmount } from "./club-events";
import { familyOf, getEvent } from "./events-data";
import { notify } from "./notify";
import { razorpayEnabled } from "./razorpay";
import { formatDate, formatTime } from "./time";
import { siteUrl } from "./url";
import type { FormState } from "./actions";

const rupees = (v: FormDataEntryValue | null) => Number(String(v ?? "").replace(/[^\d.]/g, "") || 0);
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const isTime = (s: string) => /^\d{2}:\d{2}$/.test(s);

/** Secretary or events staff create or change an event. */
export async function saveEvent(slug: string, id: string | null, _: FormState, form: FormData): Promise<FormState> {
  const { club, member, now } = await requirePermission(slug, "events");
  const str = (k: string) => String(form.get(k) ?? "").trim();
  const title = str("title");
  const date = str("date");
  const start = str("start");
  const end = str("end");
  const rsvpBy = str("rsvpBy") || date;
  const capacity = Number(str("capacity") || 0);
  const prices = { member: rupees(form.get("priceMember")), family: rupees(form.get("priceFamily")), guest: rupees(form.get("priceGuest")) };
  if (!title) return { error: "Give the event a name." };
  if (!isDate(date)) return { error: "Choose the date of the event." };
  if (!isTime(start)) return { error: "Choose the start time." };
  if (end && (!isTime(end) || end <= start)) return { error: "The end time must be after the start time." };
  if (!id && date < now.date) return { error: "The event date has passed." };
  if (!isDate(rsvpBy) || rsvpBy > date) return { error: "The reply-by date must be on or before the event." };
  if (!Number.isInteger(capacity) || capacity < 0) return { error: "Places must be a whole number (0 for no limit)." };
  if (Object.values(prices).some((p) => !Number.isFinite(p) || p < 0)) return { error: "Please check the prices." };
  const v = {
    title,
    description: str("description"),
    event_date: date,
    start_time: start,
    end_time: end || null,
    venue: str("venue") || null,
    capacity,
    price_member: rupeesToPaise(prices.member),
    price_family: rupeesToPaise(prices.family),
    price_guest: rupeesToPaise(prices.guest),
    rsvp_by: rsvpBy,
  };
  let eventId = id;
  if (id) {
    const [row] = await db()`update events set ${db()(v)} where id = ${id} and club_id = ${club.id} returning id`;
    if (!row) return { error: "Event not found." };
  } else {
    const [row] = await db()`insert into events ${db()({ ...v, club_id: club.id, created_by: member.id })} returning id`;
    eventId = row.id;
  }
  revalidatePath(`/${slug}/events`, "layout");
  redirect(`/${slug}/events/${eventId}${id ? "" : "?created=1"}`);
}

/** Cancel an event: every reply is cancelled, charges credited and attendees told. */
export async function cancelEvent(slug: string, id: string) {
  const { club, member, now } = await requirePermission(slug, "events");
  const e = await getEvent(club.id, id);
  if (!e || e.status !== "open") return;
  await db().begin(async (tx) => {
    await tx`update events set status = 'cancelled' where id = ${id}`;
    const rs = await tx`update event_rsvps set status = 'cancelled', cancelled_at = now()
      where event_id = ${id} and status = 'going' returning member_id, charge_id`;
    for (const r of rs) if (r.charge_id) await creditCharge(tx, club, now.date, r.charge_id, `${e.title} cancelled`, member.id);
    await notify(
      rs.map((r) => ({
        clubId: club.id,
        memberId: r.member_id,
        kind: "event_cancelled",
        body: `${club.name}: sorry, ${e.title} on ${formatDate(e.event_date, "long")} has been cancelled.${r.charge_id ? " Any charge for it has been taken off your bill." : ""}`,
      })),
      tx,
    );
  });
  revalidatePath(`/${slug}/events`, "layout");
}

/** Member replies: themself, family members on the account and guests. */
export async function rsvpEvent(slug: string, eventId: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member, now } = await requireMember(slug);
  const e = await getEvent(club.id, eventId);
  if (!e) return { error: "Event not found." };
  const family = await familyOf(club.id, member);
  const familyIds = [...new Set(form.getAll("family").map(String))].filter((id) => family.some((f) => f.id === id));
  const guests = parseGuestNames(String(form.get("guests") ?? ""));
  const pay = form.get("pay") === "online" && razorpayEnabled() ? "online" : "bill";
  const people = 1 + familyIds.length + guests.length;
  const err = checkRsvp({
    status: e.status,
    eventDate: e.event_date,
    rsvpBy: e.rsvp_by,
    today: now.date,
    capacity: e.capacity,
    taken: e.taken,
    people,
  });
  if (err) return { error: err };
  const amount = rsvpAmount(e, familyIds.length, guests.length);
  try {
    await db().begin(async (tx) => {
      // Lock the event so two replies cannot both take the last places.
      await tx`select id from events where id = ${e.id} for update`;
      const [{ n }] = await tx`select coalesce(sum(people), 0)::int as n from event_rsvps where event_id = ${e.id} and status = 'going'`;
      if (e.capacity > 0 && n + people > e.capacity) throw new Error("FULL");
      const already = await tx`
        select m.name from event_rsvps r, members m
        where r.event_id = ${e.id} and r.status = 'going'
          and m.id in ${tx([member.id, ...familyIds])} and (m.id = r.member_id or m.id = any(r.family_ids))`;
      if (already.length) throw new Error(`ALREADY:${already.map((a) => a.name).join(", ")}`);
      let chargeId: string | null = null;
      if (amount > 0)
        chargeId = await addCharge(tx, club, now.date, {
          accountId: accountOf(member),
          memberId: member.id,
          kind: "event",
          description: `${e.title}, ${formatDate(e.event_date)} (${people} ${people === 1 ? "person" : "people"})`,
          amount,
          dueDate: e.event_date,
          createdBy: member.id,
        });
      await tx`insert into event_rsvps (club_id, event_id, member_id, family_ids, guests, people, amount, pay, charge_id)
        values (${club.id}, ${e.id}, ${member.id}, ${familyIds}, ${guests}, ${people}, ${amount}, ${pay}, ${chargeId})`;
    });
  } catch (x) {
    const msg = (x as Error).message;
    if (msg === "FULL") return { error: "Sorry, the last places have just gone." };
    if (msg.startsWith("ALREADY:")) return { error: `Already coming: ${msg.slice(8)}.` };
    if ((x as { code?: string }).code === "23505") return { error: "You have already replied to this event." };
    throw x;
  }
  revalidatePath(`/${slug}`, "layout");
  return { ok: amount > 0 && pay === "bill" ? "You're in! The charge is on your club bill." : "You're in! See you there." };
}

/** Cancel a reply before the reply-by day (staff any time). The charge is credited. */
export async function cancelRsvp(slug: string, rsvpId: string): Promise<FormState> {
  const { club, member, now } = await requireMember(slug);
  const staff = can(member, "events");
  const [r] = await db()`
    select r.id, r.member_id, r.charge_id, r.event_id, to_char(e.rsvp_by, 'YYYY-MM-DD') as rsvp_by, e.title
    from event_rsvps r join events e on e.id = r.event_id
    where r.id = ${rsvpId} and r.club_id = ${club.id} and r.status = 'going'`;
  if (!r) return { error: "Reply not found." };
  if (!staff && r.member_id !== member.id) return { error: "Only the member who replied can cancel." };
  if (!staff && !repliesOpen(r.rsvp_by, now.date)) return { error: "The reply-by date has passed. Please call the club office." };
  await db().begin(async (tx) => {
    await tx`update event_rsvps set status = 'cancelled', cancelled_at = now() where id = ${r.id}`;
    if (r.charge_id) await creditCharge(tx, club, now.date, r.charge_id, `Reply to ${r.title} cancelled`, member.id);
  });
  revalidatePath(`/${slug}`, "layout");
  return { ok: "Your reply is cancelled." + (r.charge_id ? " The charge has been taken off your bill." : "") };
}

/** WhatsApp the event to every active member. */
export async function announceEvent(slug: string, eventId: string): Promise<FormState> {
  const { club } = await requirePermission(slug, "events");
  const e = await getEvent(club.id, eventId);
  if (!e || e.status !== "open") return { error: "Event not found." };
  const members = await db()`select id from members where club_id = ${club.id} and active and (role = 'member' or lower(category) <> 'staff')`;
  const price = e.price_member ? `${formatMoney(e.price_member)} per member + GST` : "Free";
  const body = [
    `${club.name}: ${e.title}`,
    `${formatDate(e.event_date, "long")}, ${formatTime(e.start_time)}${e.venue ? `, ${e.venue}` : ""}`,
    e.description.slice(0, 300),
    `${price}. Reply by ${formatDate(e.rsvp_by)}: ${await siteUrl()}/${slug}/events/${e.id}`,
  ]
    .filter(Boolean)
    .join("\n");
  await notify(members.map((m) => ({ clubId: club.id, memberId: m.id, kind: "event_announcement", body })));
  return { ok: `WhatsApp message queued for ${members.length} members.` };
}
