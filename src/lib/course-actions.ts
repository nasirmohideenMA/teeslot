"use server";

import { revalidatePath } from "next/cache";
import { db } from "./db";
import { requireMember, requirePermission } from "./data";
import { courseHoles } from "./course-data";
import { bagCount, formatDuration, groupAhead, MAX_CLUBS, nearestHole, parseBag, parseCourse, parseHole, type HoleMap } from "./course";
import type { FormState } from "./actions";

async function writeHole(clubId: string, h: HoleMap, source: "map" | "walk" = "map"): Promise<string> {
  const [r] = await db()`
    insert into course_holes (club_id, hole, tees, green, hazards, source, updated_at)
    values (${clubId}, ${h.hole}, ${db().json(h.tees as never)}, ${db().json(h.green as never)}, ${db().json(h.hazards as never)}, ${source}, now())
    on conflict (club_id, hole) do update set tees = excluded.tees, green = excluded.green,
      hazards = excluded.hazards, source = excluded.source, updated_at = now()
    returning updated_at`;
  return new Date(r.updated_at as string).toISOString();
}

/** Secretary saves one hole from the course map editor. `walked` when positions were recorded standing on the course. */
export async function saveHoleMap(slug: string, hole: unknown, walked = false): Promise<FormState & { updatedAt?: string }> {
  const { club } = await requireMember(slug, ["admin"]);
  const h = parseHole(hole);
  if (typeof h === "string") return { error: h };
  const updatedAt = await writeHole(club.id, h, walked ? "walk" : "map");
  revalidatePath(`/${slug}`, "layout");
  return { ok: `Hole ${h.hole} saved.`, updatedAt };
}

/** Secretary loads a whole course from a JSON file. Holes in the file replace the same holes on the map. */
export async function importCourse(slug: string, text: string): Promise<FormState> {
  const { club } = await requireMember(slug, ["admin"]);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { error: "That file isn't a course file (it couldn't be read)." };
  }
  const c = parseCourse(json);
  if (typeof c === "string") return { error: c };
  for (const h of c.holes) await writeHole(club.id, h);
  if (c.paceMinutes) await db()`update clubs set pace_minutes = ${c.paceMinutes} where id = ${club.id}`;
  revalidatePath(`/${slug}`, "layout");
  return { ok: `${c.holes.length} ${c.holes.length === 1 ? "hole" : "holes"} loaded.` };
}

/** Secretary sets how long a round should take: 9 holes and 18 holes. */
export async function savePace(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requireMember(slug, ["admin"]);
  const read = (k: string) => {
    const h = Number(form.get(`hours${k}`) || 0);
    const m = Number(form.get(`minutes${k}`) || 0);
    return Number.isInteger(h) && Number.isInteger(m) && h >= 0 && m >= 0 && m <= 59 ? h * 60 + m : NaN;
  };
  const eighteen = read("18");
  const nine = read("9");
  if (!(eighteen >= 120 && eighteen <= 420)) return { error: "For 18 holes, enter a time between 2 and 7 hours, e.g. 4 hours 14 minutes." };
  if (!(nine >= 60 && nine <= 240)) return { error: "For 9 holes, enter a time between 1 and 4 hours, e.g. 2 hours 7 minutes." };
  await db()`update clubs set pace_minutes = ${eighteen}, pace9_minutes = ${nine} where id = ${club.id}`;
  revalidatePath(`/${slug}`, "layout");
  return { ok: `Pace saved: ${formatDuration(nine)} for 9 holes, ${formatDuration(eighteen)} for 18.` };
}

/** Secretary picks the score card marks: the usual ones, or the club's own (circle = par, triangle = birdie). */
export async function saveCardMarks(slug: string, form: FormData) {
  const { club } = await requireMember(slug, ["admin"]);
  const marks = form.get("marks") === "club" ? "club" : "standard";
  await db()`update clubs set card_marks = ${marks} where id = ${club.id}`;
  revalidatePath(`/${slug}`, "layout");
}

/** Secretary marks which holes are sheltered by trees (less wind felt there); the rest are open. */
export async function saveSheltered(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requireMember(slug, ["admin"]);
  const holes = [...new Set(form.getAll("sheltered").map(Number))].filter((h) => Number.isInteger(h) && h >= 1 && h <= 18).sort((a, b) => a - b);
  await db()`update clubs set sheltered_holes = ${holes} where id = ${club.id}`;
  revalidatePath(`/${slug}`, "layout");
  return { ok: holes.length ? `Saved: ${holes.length} sheltered, ${18 - holes.length} open.` : "Saved: every hole open." };
}

/** The desk sets today's flag position on every green (front, middle or back), or clears it. Today only. */
export async function setTodayFlag(slug: string, flag: string) {
  const { club, now } = await requirePermission(slug, "teesheet");
  const f = flag === "front" || flag === "middle" || flag === "back" ? flag : null;
  await db()`update clubs set flag = ${f}, flag_on = ${f ? now.date : null} where id = ${club.id}`;
  revalidatePath(`/${slug}`, "layout");
}

export async function setDistanceUnit(slug: string, unit: "yd" | "m") {
  const { member } = await requireMember(slug, undefined, { guests: true });
  await db()`update members set distance_unit = ${unit === "m" ? "m" : "yd"} where id = ${member.id}`;
}

export async function setShareLocation(slug: string, on: boolean) {
  const { member } = await requireMember(slug, undefined, { guests: true });
  await db()`update members set share_location = ${!!on} where id = ${member.id}`;
  if (!on) await db()`delete from gps_positions where member_id = ${member.id}`;
}

/** The phone sends where the player is (only when they chose to share). Returns the hole we think they are on. */
export async function postPosition(
  slug: string,
  p: { lat: number; lng: number; accuracy?: number | null },
): Promise<{ hole: number | null; ahead?: { lat: number; lng: number; hole: number; metres: number } | null } | { error: string }> {
  const { club, member, now } = await requireMember(slug, undefined, { guests: true });
  const lat = Number(p?.lat);
  const lng = Number(p?.lng);
  const acc = Number(p?.accuracy);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)
    return { error: "Bad position." };
  const sql = db();
  const [me] = await sql`select share_location from members where id = ${member.id}`;
  if (!me?.share_location) return { error: "Location sharing is off." };
  const holes = await courseHoles(club.id);
  const hole = nearestHole(holes, { lat, lng });
  const [b] = await sql`
    select b.id from bookings b join booking_players p on p.booking_id = b.id and p.member_id = ${member.id}
    where b.club_id = ${club.id} and b.play_date = ${now.date} and b.status <> 'cancelled'
    order by abs(extract(epoch from b.tee_time) / 60 - ${now.minutes}) limit 1`;
  // At most one position every 20 seconds per player.
  const [recent] = await sql`
    select 1 from gps_positions where member_id = ${member.id} and recorded_at > now() - interval '20 seconds'`;
  if (!recent)
    await sql`
      insert into gps_positions (club_id, member_id, booking_id, lat, lng, accuracy, hole)
      values (${club.id}, ${member.id}, ${b?.id ?? null}, ${lat}, ${lng}, ${Number.isFinite(acc) ? acc : null}, ${hole})`;
  // The group ahead: other sharing players' latest positions from the last 3 minutes, not in this player's booking.
  // Only a position and hole go back (no name), and only to players who share their own location.
  let ahead = null;
  try {
    const others = await sql<{ lat: number; lng: number; hole: number | null }[]>`
      select distinct on (g.member_id) g.lat, g.lng, g.hole from gps_positions g
      where g.club_id = ${club.id} and g.member_id <> ${member.id} and g.recorded_at > now() - interval '3 minutes'
        and (g.booking_id is null or ${b?.id ?? null}::uuid is null or g.booking_id <> ${b?.id ?? null}::uuid)
      order by g.member_id, g.recorded_at desc`;
    ahead = groupAhead({ lat, lng }, hole, holes, others.map((o) => ({ lat: Number(o.lat), lng: Number(o.lng), hole: o.hole })));
  } catch {
    ahead = null;
  }
  return { hole, ahead };
}

/** A player saves the clubs in their bag, their carry distances and favourites. */
export async function saveBag(slug: string, bag: unknown): Promise<FormState> {
  const { member } = await requireMember(slug, undefined, { guests: true });
  const clean = parseBag(bag);
  if (!clean.some((c) => c.inBag)) return { error: "Put at least one club in your bag." };
  if (bagCount(clean) > MAX_CLUBS) return { error: `The rules allow ${MAX_CLUBS} clubs, putter included. Take some out first.` };
  await db()`update members set bag = ${db().json(clean as never)} where id = ${member.id}`;
  revalidatePath(`/${slug}`, "layout");
  return { ok: "Bag saved." };
}
