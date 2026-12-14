"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "./db";
import { requireMember } from "./data";
import { parseHoles } from "./handicap";
import { getRound } from "./scores";
import type { FormState } from "./actions";

/** Secretary adds or updates a set of tees (matched by name). */
export async function saveTeeSet(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requireMember(slug, ["admin"]);
  const name = String(form.get("name") ?? "").trim();
  const rating = Number(form.get("rating"));
  const slope = Number(form.get("slope"));
  const par = parseHoles(String(form.get("par") ?? ""));
  const si = parseHoles(String(form.get("strokeIndex") ?? ""));
  if (!name) return { error: "Give the tees a name, e.g. White." };
  if (!(rating >= 50 && rating <= 85)) return { error: "Course rating should be a number like 70.4." };
  if (!(Number.isInteger(slope) && slope >= 55 && slope <= 155)) return { error: "Slope is a whole number from 55 to 155 (113 is average)." };
  if (!par || par.some((p) => p < 3 || p > 6)) return { error: "Par needs 18 numbers, each 3, 4, 5 or 6." };
  if (!si || [...si].sort((a, b) => a - b).some((n, i) => n !== i + 1))
    return { error: "Stroke index needs the numbers 1 to 18, each used once." };
  await db()`
    insert into tee_sets (club_id, name, rating, slope, par, stroke_index)
    values (${club.id}, ${name}, ${rating}, ${slope}, ${par}, ${si})
    on conflict (club_id, name) do update set rating = excluded.rating, slope = excluded.slope,
      par = excluded.par, stroke_index = excluded.stroke_index, active = true`;
  revalidatePath(`/${slug}`, "layout");
  return { ok: `${name} tees saved.` };
}

export async function removeTeeSet(slug: string, id: string) {
  const { club } = await requireMember(slug, ["admin"]);
  await db()`update tee_sets set active = false where id = ${id} and club_id = ${club.id}`;
  revalidatePath(`/${slug}`, "layout");
}

/** A member enters their own score; a playing partner confirms it. */
export async function submitRound(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member, now } = await requireMember(slug);
  const sql = db();
  const teeId = String(form.get("tee") ?? "");
  const holes = Number(form.get("holes")) === 9 ? 9 : 18;
  const startHole = holes === 9 && Number(form.get("start")) === 10 ? 10 : 1;
  const playedOn = String(form.get("date") ?? "");
  const markerId = String(form.get("marker") ?? "");
  const bookingId = String(form.get("booking") ?? "") || null;

  const [tee] = await sql`select id from tee_sets where id = ${teeId} and club_id = ${club.id} and active`;
  if (!tee) return { error: "Choose the tees you played." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(playedOn) || playedOn > now.date) return { error: "Choose the day you played (not a future day)." };
  const oldest = new Date(`${now.date}T00:00:00Z`);
  oldest.setUTCDate(oldest.getUTCDate() - 30);
  if (playedOn < oldest.toISOString().slice(0, 10)) return { error: "Scores can be entered up to 30 days after the round." };
  if (!markerId || markerId === member.id) return { error: "Choose the playing partner who will confirm your score." };
  const [marker] = await sql`select id from members where id = ${markerId} and club_id = ${club.id} and active`;
  if (!marker) return { error: "Choose the playing partner who will confirm your score." };

  const first = startHole === 10 ? 9 : 0;
  const scores: number[] = [];
  for (let i = 0; i < holes; i++) {
    const v = Number(form.get(`h${first + i + 1}`));
    if (!Number.isInteger(v) || v < 1 || v > 20) return { error: `Enter your strokes for hole ${first + i + 1}.` };
    scores.push(v);
  }
  // Putts are optional: kept only when every hole has them and none is more than the strokes.
  const putts: number[] = [];
  for (let i = 0; i < holes; i++) {
    const raw = form.get(`p${first + i + 1}`);
    const v = raw == null || raw === "" ? NaN : Number(raw);
    if (!Number.isInteger(v) || v < 0 || v > scores[i]) break;
    putts.push(v);
  }

  if (bookingId) {
    const [ok] = await sql`
      select 1 from bookings b where b.id = ${bookingId} and b.club_id = ${club.id}
        and exists (select 1 from booking_players p where p.booking_id = b.id and p.member_id = ${member.id})`;
    if (!ok) return { error: "That booking isn't yours." };
  }

  try {
    await sql`
      insert into rounds (club_id, member_id, tee_set_id, played_on, start_hole, holes, scores, putts, marker_id, booking_id)
      values (${club.id}, ${member.id}, ${teeId}, ${playedOn}, ${startHole}, ${holes}, ${scores},
        ${putts.length === holes ? putts : null}, ${markerId}, ${bookingId})`;
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { error: "You have already entered a score for this booking." };
    throw e;
  }
  revalidatePath(`/${slug}/scores`);
  revalidatePath(`/${slug}/golf`);
  redirect(`/${slug}/${form.get("from") === "play" ? "golf" : "scores"}?saved=1`);
}

/** The marker confirms or turns down a partner's score. */
export async function confirmRound(slug: string, id: string, confirm: boolean) {
  const { club, member } = await requireMember(slug);
  const r = await getRound(club.id, id);
  if (!r || r.marker_id !== member.id || r.status !== "pending") return;
  await db()`update rounds set status = ${confirm ? "confirmed" : "rejected"}, confirmed_at = now() where id = ${id}`;
  revalidatePath(`/${slug}`, "layout");
}

/** A player can take back their own round while it is waiting or was turned down. */
export async function deleteRound(slug: string, id: string) {
  const { club, member } = await requireMember(slug);
  await db()`delete from rounds where id = ${id} and club_id = ${club.id} and member_id = ${member.id} and status <> 'confirmed'`;
  revalidatePath(`/${slug}/scores`);
}
