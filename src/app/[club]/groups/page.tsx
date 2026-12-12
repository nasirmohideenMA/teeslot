import Link from "next/link";
import { clubMembers, requireMember } from "@/lib/data";
import { db } from "@/lib/db";
import { groupsOf, reservedTimes } from "@/lib/booking-data";
import { DAY_NAMES_LONG, weekdayOf } from "@/lib/booking";
import { addDays, slotTimes } from "@/lib/rules";
import { deleteGroup } from "@/lib/booking-actions";
import { NewGroupForm, StandingForm } from "@/components/booking/GroupForms";

export default async function GroupsPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member, now } = await requireMember(slug);
  const [groups, members, requests, reserved] = await Promise.all([
    groupsOf(club.id, { kind: "regular", ownerId: member.id }),
    clubMembers(club.id),
    db()`select s.group_id, s.weekday, to_char(s.tee_time, 'HH24:MI') as time, s.start_tee, s.status
         from standing_requests s join player_groups g on g.id = s.group_id
         where g.owner_id = ${member.id} order by s.created_at desc`,
    reservedTimes(club.id),
  ]);
  const mine = reserved.filter((r) => r.member_ids.includes(member.id));
  // Tee times on a weekday, for the weekly slot request.
  let weekday = now.date;
  while (weekdayOf(weekday) !== 2) weekday = addDays(weekday, 1);
  const times = slotTimes(club.rules, weekday);

  return (
    <div className="mx-auto max-w-lg">
      <Link href={`/${slug}/bookings`} className="text-sm text-neutral-600">← My bookings</Link>
      <h1 className="mt-2 text-xl font-semibold">My groups</h1>
      <p className="mt-1 text-sm text-neutral-600">
        Save the members you usually play with, then book them all in one tap when you pick a tee time.
      </p>

      {groups.map((g) => {
        const reqs = requests.filter((r) => r.group_id === g.id);
        const standing = reserved.filter((r) => r.group_id === g.id && r.auto_book);
        return (
          <div key={g.id} className="card mt-4 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-semibold">{g.name}</div>
                <div className="text-sm text-neutral-600">{g.members.map((m) => (m.id === member.id ? "You" : m.name)).join(", ")}</div>
              </div>
              <form action={deleteGroup.bind(null, slug, g.id)}>
                <button className="text-sm text-red-600">Delete</button>
              </form>
            </div>
            {standing.map((s) => (
              <p key={s.id} className="mt-2 rounded-lg bg-green-50 p-2 text-sm text-green-800">
                Weekly tee time: {DAY_NAMES_LONG[s.weekday]}s at {s.start_time}, hole {s.start_tee} start. Booked for you automatically.
              </p>
            ))}
            {reqs.filter((r) => r.status !== "approved").slice(0, 1).map((r, i) => (
              <p key={i} className="mt-2 text-sm text-neutral-600">
                Weekly tee time {DAY_NAMES_LONG[r.weekday]}s at {r.time}:{" "}
                {r.status === "pending" ? "waiting for the secretary" : "not approved"}
              </p>
            ))}
            {!standing.length && !reqs.some((r) => r.status === "pending") && (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm text-brand">Ask the club for a weekly tee time</summary>
                <StandingForm slug={slug} groupId={g.id} times={times} tees={club.rules.startTees} />
              </details>
            )}
          </div>
        );
      })}

      <h2 className="mt-6 font-semibold">New group</h2>
      <NewGroupForm
        slug={slug}
        me={member.id}
        members={members.filter((m) => m.role === "member").map((m) => ({ id: m.id, name: m.name, category: m.category }))}
        maxPlayers={club.rules.maxPlayers}
      />

      {mine.length > 0 && (
        <>
          <h2 className="mt-6 font-semibold">Club reserved times you can book</h2>
          <ul className="card mt-2 divide-y divide-neutral-100">
            {mine.map((r) => (
              <li key={r.id} className="p-3 text-sm">
                <span className="font-medium">{r.group_name}</span> · {DAY_NAMES_LONG[r.weekday]}s {r.start_time} to {r.end_time}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
