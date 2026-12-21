"use server";

import { db } from "./db";
import { requireMember } from "./data";
import { isClubName, MAX_SHOT_METRES, MIN_SHOT_METRES } from "./shots";
import { haversine, type LatLng } from "./course";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const okPoint = (p: unknown): p is LatLng =>
  !!p && typeof p === "object" && Number.isFinite((p as LatLng).lat) && Number.isFinite((p as LatLng).lng) &&
  Math.abs((p as LatLng).lat) <= 90 && Math.abs((p as LatLng).lng) <= 180;

/** Measure shot: where the player hit from, where the ball lies, and the club (pre-filled with the suggested one). */
export async function markShot(slug: string, s: { hole: number; to: LatLng; from: LatLng | null; metres: number | null; golfClub?: string | null }) {
  const { club, member, now } = await requireMember(slug, undefined, { guests: true });
  if (!Number.isInteger(s?.hole) || s.hole < 1 || s.hole > 18 || !okPoint(s.to)) return { error: "Couldn't mark that shot." };
  const from = okPoint(s.from) ? s.from : null;
  // The length is measured here from the two points; the phone only says whether its fix was good enough.
  const d = from ? Math.round(haversine(from, s.to) * 10) / 10 : null;
  const m = d != null && s.metres != null && d >= MIN_SHOT_METRES && d <= MAX_SHOT_METRES ? d : null;
  const golfClub = isClubName(s.golfClub) ? s.golfClub : null;
  const [r] = await db()`
    insert into shots (club_id, member_id, played_on, hole, from_lat, from_lng, to_lat, to_lng, metres, golf_club)
    values (${club.id}, ${member.id}, ${now.date}, ${s.hole}, ${from?.lat ?? null}, ${from?.lng ?? null}, ${s.to.lat}, ${s.to.lng}, ${m}, ${golfClub})
    returning id`;
  return { id: r.id as string };
}

/** The player says which club they hit (or clears it). */
export async function setShotClub(slug: string, id: string, golfClub: string | null) {
  const { member } = await requireMember(slug, undefined, { guests: true });
  if (!UUID.test(String(id)) || (golfClub != null && !isClubName(golfClub))) return;
  await db()`update shots set golf_club = ${golfClub} where id = ${id} and member_id = ${member.id}`;
}

/** Take back a mark tapped by mistake. */
export async function undoShot(slug: string, id: string) {
  const { member } = await requireMember(slug, undefined, { guests: true });
  if (!UUID.test(String(id))) return;
  await db()`delete from shots where id = ${id} and member_id = ${member.id}`;
}

/** Forget every shot the player has marked. */
export async function clearShots(slug: string) {
  const { member } = await requireMember(slug, undefined, { guests: true });
  await db()`delete from shots where member_id = ${member.id}`;
}
