import Link from "next/link";
import { redirect } from "next/navigation";
import { can } from "@/lib/permissions";
import { canRunCoach, coachHours, coachLessons, coachOf, getCoach, listBatches, requireClubUser } from "@/lib/extras-data";
import { cancelLesson, saveHours } from "@/lib/extras-actions";
import { addDays, daysLabel, WEEKDAYS } from "@/lib/extras";
import { formatDate, formatTime } from "@/lib/time";
import { ActionButton, ActionForm } from "@/components/extras/forms";

/** A coach's own page: lessons coming up, their batches, and weekly hours. Academy staff can open any coach's. */
export default async function CoachPage({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ coach?: string }>;
}) {
  const slug = (await params).club;
  const sp = await searchParams;
  const u = await requireClubUser(slug);
  const { club, member, now } = u;
  const coach = sp.coach && (await canRunCoach(u, sp.coach)) ? await getCoach(club.id, sp.coach) : await coachOf(club.id, u);
  if (!coach) redirect(`/${slug}/club`);
  const staff = !!member && can(member, "academy");
  const [lessons, batches, hours] = await Promise.all([
    coachLessons(coach.id, now.date, addDays(now.date, 13)),
    listBatches(club.id, { coachId: coach.id, openFrom: now.date }),
    coachHours(coach.id),
  ]);
  const byDay = new Map<string, typeof lessons>();
  for (const l of lessons) byDay.set(l.lesson_date, [...(byDay.get(l.lesson_date) ?? []), l]);
  const hoursOn = (d: number) => hours.filter((h) => h.weekday === d);
  const order = [1, 2, 3, 4, 5, 6, 0];

  return (
    <div className="mx-auto max-w-2xl">
      {staff && <Link href={`/${slug}/club/coaches`} className="text-sm text-neutral-600">← Coaches</Link>}
      <h1 className="mt-2 text-xl font-semibold">{coach.name}</h1>
      {staff && (
        <Link href={`/${slug}/club/coaches?edit=${coach.id}`} className="text-sm text-brand underline">Edit fee, length and pay</Link>
      )}

      <h2 className="mt-6 font-semibold">Lessons in the next two weeks</h2>
      {lessons.length === 0 && <p className="mt-2 text-sm text-neutral-600">No lessons booked.</p>}
      {[...byDay.entries()].map(([d, list]) => (
        <div key={d} className="mt-3">
          <div className="text-sm font-medium text-neutral-500">{d === now.date ? "Today" : formatDate(d, "long")}</div>
          <ul className="card mt-1 divide-y divide-neutral-100">
            {list.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div>
                  <div className="font-medium">{formatTime(l.start_time)} · {l.client_name}</div>
                  <div className="text-sm text-neutral-500">
                    <a href={`tel:${l.client_phone}`} className="underline">{l.client_phone}</a> · {l.minutes} min · {l.member_id ? "member" : "non-member"}
                  </div>
                </div>
                <ActionButton action={cancelLesson.bind(null, slug, l.id, true)} label="Cancel" confirm={`Cancel ${l.client_name}'s lesson? They will not be charged.`} />
              </li>
            ))}
          </ul>
        </div>
      ))}

      <h2 className="mt-8 font-semibold">Academy batches</h2>
      {batches.length === 0 && <p className="mt-2 text-sm text-neutral-600">No batches.</p>}
      <ul className="mt-2 space-y-2">
        {batches.map((b) => (
          <li key={b.id}>
            <Link href={`/${slug}/club/coach/batch/${b.id}`} className="card block p-3 hover:border-brand">
              <div className="font-medium">{b.name}</div>
              <div className="text-sm text-neutral-500">
                {daysLabel(b.days)} {formatTime(b.start_time)} · {b.enrolled} students
              </div>
              <span className="text-sm text-brand">Attendance and notes →</span>
            </Link>
          </li>
        ))}
      </ul>

      <h2 className="mt-8 font-semibold">Weekly hours for lessons</h2>
      <p className="mt-1 text-sm text-neutral-600">Members and non-members can book you in these hours. Leave a day empty if you do not teach then.</p>
      <ActionForm action={saveHours.bind(null, slug, coach.id)} submit="Save hours" className="card mt-2 space-y-2 p-4">
        {order.map((d) => {
          const [a, b] = hoursOn(d);
          return (
            <div key={d} className="grid grid-cols-[3rem_1fr] items-center gap-2 text-sm">
              <span className="font-medium">{WEEKDAYS[d]}</span>
              <div className="flex flex-wrap items-center gap-1">
                <input type="time" name={`start_${d}`} aria-label={`${WEEKDAYS[d]} from`} defaultValue={a?.start_time} className="input w-28 py-1.5" />
                <span>to</span>
                <input type="time" name={`end_${d}`} aria-label={`${WEEKDAYS[d]} to`} defaultValue={a?.end_time} className="input w-28 py-1.5" />
                <span className="ml-2 text-neutral-400">and</span>
                <input type="time" name={`start2_${d}`} aria-label={`${WEEKDAYS[d]} second from`} defaultValue={b?.start_time} className="input w-28 py-1.5" />
                <span>to</span>
                <input type="time" name={`end2_${d}`} aria-label={`${WEEKDAYS[d]} second to`} defaultValue={b?.end_time} className="input w-28 py-1.5" />
              </div>
            </div>
          );
        })}
      </ActionForm>
    </div>
  );
}
