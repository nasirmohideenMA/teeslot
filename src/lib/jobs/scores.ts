import "server-only";
import { db } from "../db";
import { normalizeRules } from "../rules";
import { notify } from "../notify";
import { baseUrl } from "../booking-data";
import { closeOvernight } from "../play-close";

/**
 * A score nobody confirmed within the club's days: remind the partner(s) once, and from then on
 * it also waits on the secretary's "Scores to approve" list. Safe to run again (marked in the same step).
 */
export async function runScoreJobs(clubId: string, nowISO: string) {
  const sql = db();
  const [club] = await sql`select id, slug, name, rules from clubs where id = ${clubId}`;
  if (!club) return {};
  // Rounds left open past midnight close first, so their scores join the usual confirm and remind steps.
  const closed = await closeOvernight(clubId);
  const days = normalizeRules(club.rules).confirmDays;
  const base = await baseUrl();
  const due = await sql`
    select r.id, r.member_id, r.marker_id, r.play_group_id, r.attested_at, m.name, to_char(r.played_on, 'DD Mon') as day
    from rounds r join members m on m.id = r.member_id
    where r.club_id = ${clubId} and r.status = 'pending' and r.marker_id is not null and r.reminded_at is null
      and r.created_at < ${nowISO}::timestamptz - make_interval(days => ${days})`;
  let reminded = 0;
  for (const r of due) {
    await sql.begin(async (tx) => {
      const [claim] = await tx`update rounds set reminded_at = now() where id = ${r.id} and reminded_at is null returning id`;
      if (!claim) return;
      if (!r.attested_at) {
        // The player never accepted their score from the group card: remind them; it now waits on the secretary too.
        await notify(
          [{ clubId, memberId: r.member_id as string, kind: "score_confirm", body: `${club.name}: please check your score from ${r.day}: ${base}/${club.slug}/scores/${r.id}. It now also goes to the secretary.` }],
          tx,
        );
        reminded++;
        return;
      }
      const partners = r.play_group_id
        ? (await tx`select member_id from play_players where group_id = ${r.play_group_id} and member_id is not null and member_id <> ${r.member_id}`).map((p) => p.member_id as string)
        : [r.marker_id as string];
      await notify(
        partners.map((id) => ({
          clubId,
          memberId: id,
          kind: "score_confirm",
          body: `${club.name}: please attest ${r.name}'s score from ${r.day}: ${base}/${club.slug}/scores. It now also goes to the secretary.`,
        })),
        tx,
      );
      reminded++;
    });
  }
  return { reminded, closed };
}
