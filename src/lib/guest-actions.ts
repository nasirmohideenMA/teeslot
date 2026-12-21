"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "./db";
import { getClubOr404, requireMember } from "./data";
import { setSession } from "./session";
import { cleanPhone, type FormState } from "./actions";
import { parseIndex as parseHandicap } from "./ghin-import";

/**
 * Play as a guest (a golfer from another club, no membership number here): name and mobile, no code.
 * The same mobile brings back the same guest, so they can come back and play any time.
 * Guests see only Play and their rounds are casual: never a handicap or competition score.
 */
export type GuestState = (FormState & { hcp?: string }) | undefined;

export async function playAsGuest(slug: string, _: GuestState, form: FormData): Promise<GuestState> {
  const club = await getClubOr404(slug);
  const name = String(form.get("name") ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  const phone = await cleanPhone(String(form.get("phone") ?? ""));
  const hcpText = String(form.get("handicap") ?? "").trim();
  const hcp = hcpText ? parseHandicap(hcpText) : null;
  // Sent back with any error, so the form keeps what was typed.
  const typed = { name, phone: String(form.get("phone") ?? ""), hcp: hcpText };
  if (name.length < 2) return { ...typed, error: "Type your name." };
  if (phone.length !== 10) return { ...typed, error: "Enter your 10 digit mobile number." };
  if (hcpText && hcp == null) return { ...typed, error: "Club handicap is a number from 0 to 54, or leave it blank." };
  const sql = db();
  const [found] = await sql`select id, active, play_guest from members where club_id = ${club.id} and phone = ${phone}`;
  if (found?.active) return { ...typed, error: `This number belongs to a member of ${club.name}. Sign in with it on the sign-in page.` };
  if (found && !found.play_guest) return { ...typed, error: "This number is on the club's list. Please ask the desk to sign you in." };
  let id = found?.id as string | undefined;
  if (id) {
    await sql`update members set name = ${name}, own_handicap = ${hcp ?? sql`own_handicap`} where id = ${id}`;
  } else {
    const [m] = await sql`
      insert into members (club_id, name, phone, category, role, active, play_guest, own_handicap)
      values (${club.id}, ${name}, ${phone}, 'Guest', 'member', false, true, ${hcp})
      on conflict (club_id, phone) do nothing returning id`;
    if (!m) return { ...typed, error: "Please try again." };
    id = m.id as string;
  }
  await setSession({ memberId: id!, clubId: club.id });
  redirect(`/${slug}/play`);
}

/** A guest sets their own club handicap, and their Handicap Index if they have one. */
export async function saveGuestHandicap(slug: string, clubHcp: string, index: string): Promise<{ error?: string }> {
  const { member } = await requireMember(slug, undefined, { guests: true });
  if (!member.play_guest) return { error: "Only guests set their own handicap." };
  const h = clubHcp.trim() ? parseHandicap(clubHcp) : null;
  const i = index.trim() ? parseHandicap(index) : null;
  if (clubHcp.trim() && h == null) return { error: "Club handicap is a number from 0 to 54." };
  if (index.trim() && i == null) return { error: "Handicap Index is a number from 0 to 54." };
  await db()`update members set own_handicap = ${h}, official_index = ${i}, official_index_on = ${i == null ? null : db()`current_date`}
    where id = ${member.id} and play_guest`;
  revalidatePath(`/${slug}/play`);
  return {};
}
