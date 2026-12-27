import "server-only";
import { db } from "./db";
import { FRESH_MINUTES, parseBag, typicalBag, type BagClub, type HeightGrid, type HoleMap, type Unit } from "./course";
import { clubStats, type ShotStat } from "./shots";

/** Every mapped hole of the club, in order. */
export async function courseHoles(clubId: string): Promise<HoleMap[]> {
  const rows = await db()`select hole, tees, green, hazards, source, updated_at from course_holes where club_id = ${clubId} order by hole`;
  return rows.map((r) => ({
    hole: r.hole as number,
    tees: r.tees ?? [],
    green: { front: r.green?.front ?? null, middle: r.green?.middle ?? null, back: r.green?.back ?? null },
    hazards: r.hazards ?? [],
    source: (r.source as HoleMap["source"]) ?? "map",
    updatedAt: r.updated_at ? new Date(r.updated_at as string).toISOString() : undefined,
  }));
}

export async function paceMinutes(clubId: string): Promise<number> {
  const [r] = await db()`select pace_minutes from clubs where id = ${clubId}`;
  return (r?.pace_minutes as number) ?? 255;
}

/** The club's pace targets in minutes: nine holes (null = half of eighteen) and eighteen. */
export async function paceTargets(clubId: string): Promise<{ nine: number | null; eighteen: number }> {
  const [r] = await db()`select pace_minutes, pace9_minutes from clubs where id = ${clubId}`;
  return { nine: (r?.pace9_minutes as number) ?? null, eighteen: (r?.pace_minutes as number) ?? 255 };
}

/** A member's distance unit and location-sharing choice. */
export async function gpsPrefs(memberId: string): Promise<{ unit: Unit; share: boolean }> {
  const [r] = await db()`select distance_unit, share_location from members where id = ${memberId}`;
  return { unit: r?.distance_unit === "m" ? "m" : "yd", share: !!r?.share_location };
}

export type LivePosition = {
  member_id: string;
  name: string;
  booking_id: string | null;
  lat: number;
  lng: number;
  accuracy: number | null;
  hole: number | null;
  age_minutes: number;
};

/** Latest position of each player who shared it in the last 15 minutes. */
export async function livePositions(clubId: string): Promise<LivePosition[]> {
  return (await db()`
    select distinct on (p.member_id) p.member_id, m.name, p.booking_id, p.lat, p.lng, p.accuracy, p.hole,
      floor(extract(epoch from now() - p.recorded_at) / 60)::int as age_minutes
    from gps_positions p join members m on m.id = p.member_id
    where p.club_id = ${clubId} and p.recorded_at > now() - make_interval(mins => ${FRESH_MINUTES}) and m.share_location
    order by p.member_id, p.recorded_at desc`) as unknown as LivePosition[];
}

/** The player's bag (the standard bag until they change it). */
/** The player's bag, or (never set) a typical bag for their handicap: members and guests alike (Nasir, 21 Dec 2026). */
export async function memberBag(memberId: string, handicap: number | null = null): Promise<BagClub[]> {
  const [r] = await db()`select bag from members where id = ${memberId}`;
  return r?.bag ? parseBag(r.bag) : typicalBag(handicap);
}

/** Ground heights over the club's course, if known. */
export async function courseHeights(clubId: string): Promise<HeightGrid | null> {
  const [r] = await db()`select course_heights from clubs where id = ${clubId}`;
  const g = r?.course_heights as HeightGrid | null;
  return g && Array.isArray(g.h) && g.h.length === g.cols * g.rows ? g : null;
}

/** The player's real club distances from the shots they chose to mark. Empty if they never marked any. */
export async function memberShotStats(memberId: string): Promise<ShotStat[]> {
  const rows = await db()`select golf_club, metres from shots where member_id = ${memberId} and golf_club is not null and metres is not null`;
  return clubStats(rows.map((r) => ({ club: r.golf_club as string, metres: Number(r.metres) })));
}
