import "server-only";
import { db } from "./db";
import { FRESH_MINUTES, type HoleMap, type Unit } from "./course";

/** Every mapped hole of the club, in order. */
export async function courseHoles(clubId: string): Promise<HoleMap[]> {
  const rows = await db()`select hole, tees, green, hazards, source from course_holes where club_id = ${clubId} order by hole`;
  return rows.map((r) => ({
    hole: r.hole as number,
    tees: r.tees ?? [],
    green: { front: r.green?.front ?? null, middle: r.green?.middle ?? null, back: r.green?.back ?? null },
    hazards: r.hazards ?? [],
    source: (r.source as HoleMap["source"]) ?? "map",
  }));
}

export async function paceMinutes(clubId: string): Promise<number> {
  const [r] = await db()`select pace_minutes from clubs where id = ${clubId}`;
  return (r?.pace_minutes as number) ?? 255;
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
