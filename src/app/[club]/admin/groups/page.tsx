import Link from "next/link";
import { clubMembers, requireMember } from "@/lib/data";
import { db } from "@/lib/db";
import { groupsOf, reservedTimes } from "@/lib/booking-data";
import { DAY_NAMES_LONG } from "@/lib/booking";
import { decideStanding, removeReservedTime, setGroupMembers } from "@/lib/booking-actions";
import ReservedTimeForm from "@/components/booking/ReservedTimeForm";

export default async function ReservedPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club } = await requireMember(slug, ["admin"]);
  const [times, reservedGroups, regular, members, pending] = await Promise.all([
    reservedTimes(club.id),
    groupsOf(club.id, { kind: "reserved" }),
    groupsOf(club.id, { kind: "regular" }),
    clubMembers(club.id),
    db()`select s.id, s.group_id, s.weekday, to_char(s.tee_time, 'HH24:MI') as time, s.start_tee, s.holes, g.name
         from standing_requests s join player_groups g on g.id = s.group_id
         where s.club_id = ${club.id} and s.status = 'pending' order by s.created_at`,
  ]);
  const groups = [...reservedGroups, ...regular];
  const options = members.filter((m) => m.role === "member").map((m) => ({ id: m.id, name: m.name, category: m.category }));

  return (
    <div className="mx-auto max-w-2xl">
      <Link href={`/${slug}/admin`} className="text-sm text-neutral-600">← Club settings</Link>
      <h1 className="mt-2 text-xl font-semibold">Reserved times and groups</h1>
      <p className="mt-1 text-sm text-neutral-600">
        Weekly times only a group can book, like Ladies on Tuesday mornings. Regular groups can also ask for a standing weekly
        tee time, which the app then books for them as soon as the day opens.
      </p>

      {pending.length > 0 && (
        <>
          <h2 className="mt-6 font-semibold">Weekly tee times to approve</h2>
          <ul className="card mt-2 divide-y divide-neutral-100">
            {pending.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <div>
                  <div className="font-medium">{r.name}</div>
                  <div className="text-neutral-600">
                    {DAY_NAMES_LONG[r.weekday]}s at {r.time}, hole {r.start_tee} start, {r.holes} holes ·{" "}
                    {groups.find((g) => g.id === r.group_id)?.members.map((m) => m.name).join(", ")}
                  </div>
                </div>
                <div className="flex gap-2">
                  <form action={decideStanding.bind(null, slug, r.id, true)}>
                    <button className="btn">Approve</button>
                  </form>
                  <form action={decideStanding.bind(null, slug, r.id, false)}>
                    <button className="btn-quiet">Decline</button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2 className="mt-6 font-semibold">Reserved times</h2>
      {groups.filter((g) => times.some((t) => t.group_id === g.id)).map((g) => (
        <div key={g.id} className="card mt-2 p-4 text-sm">
          <div className="font-semibold">{g.name}{g.kind === "regular" ? " (regular group)" : ""}</div>
          <ul className="mt-1">
            {times.filter((t) => t.group_id === g.id).map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-2 py-1">
                <span>
                  {DAY_NAMES_LONG[t.weekday]}s {t.start_time} to {t.end_time} · {t.start_tee ? `Hole ${t.start_tee}` : "Both tees"}
                  {t.auto_book ? " · booked automatically each week" : ""}
                </span>
                <form action={removeReservedTime.bind(null, slug, t.id)}>
                  <button className="text-red-600">Remove</button>
                </form>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap gap-1">
            {g.members.map((m) => (
              <form key={m.id} action={setGroupMembers.bind(null, slug, g.id)}>
                <input type="hidden" name="remove" value={m.id} />
                <button className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs" title="Remove from group">{m.name} ×</button>
              </form>
            ))}
          </div>
          <form action={setGroupMembers.bind(null, slug, g.id)} className="mt-2 flex gap-2">
            <select name="add" className="input py-1.5" defaultValue="" aria-label="Add a member">
              <option value="" disabled>Add a member…</option>
              {options.filter((o) => !g.members.some((m) => m.id === o.id)).map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
            <button className="btn-quiet">Add</button>
          </form>
        </div>
      ))}
      {!times.length && <p className="mt-2 text-sm text-neutral-600">No reserved times yet.</p>}

      <h2 className="mt-6 font-semibold">Add a reserved time</h2>
      <ReservedTimeForm slug={slug} groups={reservedGroups} members={options} tees={club.rules.startTees} />
    </div>
  );
}
