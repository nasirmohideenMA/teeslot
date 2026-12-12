import { db } from "../db";

/** Daily clean-up: player positions are kept for one day only. Returns how many were deleted. */
export async function runGpsJobs(clubId: string, nowISO: string): Promise<{ deleted: number }> {
  const rows = await db()`
    delete from gps_positions where club_id = ${clubId} and recorded_at < ${nowISO}::timestamptz - interval '1 day'
    returning id`;
  return { deleted: rows.length };
}
