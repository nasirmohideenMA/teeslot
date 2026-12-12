import "server-only";
import { db } from "../db";
import { getClub } from "../data";
import { clubNow } from "../time";
import { billEnrolment } from "../extras-billing";

/**
 * Scheduled work for club extras. Run once a day (any time; safe to run again):
 * bills each monthly academy fee when its month arrives, for members (on their bill) and non-members (pay at the desk).
 */
export async function runExtrasJobs(clubId: string, nowISO: string) {
  const [row] = await db()`select slug from clubs where id = ${clubId}`;
  const club = row && (await getClub(row.slug));
  if (!club) return { academyBilled: 0 };
  const today = clubNow(club.timezone, new Date(nowISO)).date;
  const due = await db()`
    select e.id from enrolments e join batches b on b.id = e.batch_id
    where e.club_id = ${club.id} and e.status = 'active' and b.active and b.fee > 0
      and b.start_date <= ${today} and to_char(b.end_date, 'YYYY-MM') >= ${today.slice(0, 7)}`;
  let academyBilled = 0;
  for (const e of due) academyBilled += await db().begin((tx) => billEnrolment(tx, club, today, e.id));
  return { academyBilled };
}
