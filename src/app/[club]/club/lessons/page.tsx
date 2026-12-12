import Link from "next/link";
import { listCoaches, myLessons, requireClubUser } from "@/lib/extras-data";
import { cancelLesson } from "@/lib/extras-actions";
import { lessonCancel } from "@/lib/extras";
import { formatMoney } from "@/lib/billing";
import { formatDate, formatTime } from "@/lib/time";
import { ActionButton } from "@/components/extras/forms";

export default async function Lessons({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ booked?: string }>;
}) {
  const slug = (await params).club;
  const { booked } = await searchParams;
  const u = await requireClubUser(slug);
  const { club, member, now, extras } = u;
  const [coaches, mine] = await Promise.all([listCoaches(club.id), myLessons(club.id, u, now.date)]);
  const gst = club.billing.gstRate > 0 ? " + GST" : "";
  const late = extras.lateCancelCharged
    ? `Cancel free up to ${extras.lessonCancelHours} hours before. Later cancellations pay the full fee.`
    : "You can cancel any time before the lesson starts.";

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-xl font-semibold">Golf lessons</h1>
      {booked && (
        <p className="mt-3 rounded-lg bg-green-50 p-3 text-sm text-green-800">
          Lesson booked. {member ? "The fee is on your club bill." : "Please pay at the club desk before the lesson."}
        </p>
      )}
      {mine.length > 0 && (
        <>
          <h2 className="mt-5 font-semibold">Your lessons</h2>
          <ul className="card mt-2 divide-y divide-neutral-100">
            {mine.map((l) => {
              const c = lessonCancel(extras, now, l.lesson_date, l.start_time);
              return (
                <li key={l.id} className="flex items-center justify-between gap-3 p-3">
                  <div>
                    <div className="font-medium">{formatDate(l.lesson_date, "long")}, {formatTime(l.start_time)}</div>
                    <div className="text-sm text-neutral-500">{l.coach_name} · {l.minutes} min</div>
                  </div>
                  {c.allowed && (
                    <ActionButton
                      action={cancelLesson.bind(null, slug, l.id, false)}
                      label="Cancel"
                      confirm={c.late && extras.lateCancelCharged ? "This is a late cancellation, so the fee still applies. Cancel anyway?" : "Cancel this lesson?"}
                    />
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-neutral-500">{late}</p>
        </>
      )}

      <h2 className="mt-6 font-semibold">Coaches</h2>
      {coaches.length === 0 && <p className="mt-2 text-sm text-neutral-600">No coaches are taking bookings yet.</p>}
      <ul className="mt-2 space-y-3">
        {coaches.map((c) => (
          <li key={c.id}>
            <Link href={`/${slug}/club/lessons/${c.id}`} className="card block p-4 hover:border-brand">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold">{c.name}</span>
                <span className="text-sm text-neutral-600">
                  {c.lesson_fee ? `${formatMoney(c.lesson_fee)}${gst}` : "Free"} · {c.lesson_minutes} min
                </span>
              </div>
              {c.about && <p className="mt-1 text-sm text-neutral-600">{c.about}</p>}
              <span className="mt-2 inline-block text-sm text-brand">See free times →</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
