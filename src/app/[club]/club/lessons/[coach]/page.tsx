import Icon from "@/components/ui/Icon";
import Link from "@/components/ui/Link";
import { notFound } from "next/navigation";
import { coachHours, coachLessons, getCoach, requireClubUser } from "@/lib/extras-data";
import { bookLesson } from "@/lib/extras-actions";
import { lessonDates, lessonSlots } from "@/lib/extras";
import { formatMoney, gstOn } from "@/lib/billing";
import { formatDate, formatTime } from "@/lib/time";
import { ActionForm } from "@/components/extras/forms";

export default async function CoachCalendar({
  params,
  searchParams,
}: {
  params: Promise<{ club: string; coach: string }>;
  searchParams: Promise<{ date?: string; time?: string }>;
}) {
  const { club: slug, coach: coachId } = await params;
  const sp = await searchParams;
  const { club, member, now, extras } = await requireClubUser(slug);
  const coach = await getCoach(club.id, coachId);
  if (!coach || !coach.active) notFound();
  const dates = lessonDates(extras, now.date);
  const hours = await coachHours(coach.id);
  const workDays = new Set(hours.map((h) => h.weekday));
  const works = (d: string) => workDays.has(new Date(`${d}T00:00:00Z`).getUTCDay());
  const freeOn = async (d: string) => lessonSlots(hours, d, coach.lesson_minutes, await coachLessons(coach.id, d, d), now);
  // With no day picked, open on the first day the coach has a free time (not on a day off or a finished today).
  let date = sp.date && dates.includes(sp.date) ? sp.date : "";
  if (!date) {
    for (const d of dates.filter(works).slice(0, 7)) {
      if ((await freeOn(d)).length) {
        date = d;
        break;
      }
    }
  }
  date ||= dates[0];
  const slots = await freeOn(date);
  const time = sp.time && slots.includes(sp.time) ? sp.time : null;
  const total = coach.lesson_fee + gstOn(coach.lesson_fee, club.billing.gstRate);
  const q = (d: string, t?: string) => `/${slug}/club/lessons/${coach.id}?date=${d}${t ? `&time=${t}` : ""}`;

  return (
    <div className="mx-auto max-w-lg">
      <Link href={`/${slug}/club/lessons`} className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-ink"><Icon name="back" className="size-4" />Lessons</Link>
      <h1 className="mt-2">{coach.name}</h1>
      <p className="text-sm text-muted">
        {coach.lesson_minutes} minute lesson · {coach.lesson_fee ? formatMoney(total) : "Free"}
        {coach.lesson_fee && club.billing.gstRate ? " incl. GST" : ""}
      </p>
      {hours.length === 0 ? (
        <p className="mt-6 text-muted">This coach has not set their hours yet.</p>
      ) : (
        <>
          <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {dates.map((d) => {
              const [wd, rest] = formatDate(d).split(", ");
              const on = d === date;
              const off = !works(d);
              return (
                <Link
                  key={d}
                  href={q(d)}
                  className={`flex min-w-16 flex-col items-center rounded-xl border px-3 py-2 text-sm ${on ? "border-brand bg-brand text-white" : off ? "border-line/70 bg-canvas text-faint" : "border-line bg-white"}`}
                >
                  <span className={on ? "text-white/80" : "text-muted"}>{d === now.date ? "Today" : wd}</span>
                  <span className="whitespace-nowrap font-medium">{rest ?? wd}</span>
                </Link>
              );
            })}
          </div>
          {slots.length === 0 ? (
            <p className="mt-6 text-muted">No free times on {formatDate(date, "long")}. Pick another day.</p>
          ) : (
            <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {slots.map((t) => (
                <li key={t}>
                  <Link
                    href={q(date, t)}
                    scroll={false}
                    className={`block rounded-lg border p-2 text-center font-medium ${t === time ? "border-brand bg-brand text-white" : "border-line bg-white hover:border-brand"}`}
                  >
                    {formatTime(t)}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {time && (
            <ActionForm action={bookLesson.bind(null, slug, coach.id, date, time)} submit="Book lesson" className="card mt-4 space-y-3 p-4">
              <div>
                <div className="text-sm text-muted">{formatDate(date, "long")}</div>
                <div className="text-2xl font-semibold">{formatTime(time)}</div>
                <div className="text-sm text-muted">with {coach.name}, {coach.lesson_minutes} minutes</div>
              </div>
              <div>
                <label className="label" htmlFor="notes">Anything the coach should know? (optional)</label>
                <input id="notes" name="notes" className="input" placeholder="e.g. Beginner, working on my swing" />
              </div>
              {coach.lesson_fee > 0 && (
                <p className="text-sm text-muted">
                  {formatMoney(total)} {member ? "goes on your club bill." : "is paid at the club desk."}
                </p>
              )}
            </ActionForm>
          )}
        </>
      )}
    </div>
  );
}
