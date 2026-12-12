import Link from "next/link";
import { notFound } from "next/navigation";
import { can } from "@/lib/permissions";
import { attendanceFor, batchEnrolments, canRunCoach, getBatch, requireClubUser } from "@/lib/extras-data";
import { saveAttendance, saveNote } from "@/lib/extras-actions";
import { batchSessions, daysLabel, defaultSession } from "@/lib/extras";
import { formatDate, formatTime } from "@/lib/time";
import { ActionForm } from "@/components/extras/forms";

/** Coach's phone screen for one batch: tick who came, and write term-end notes. */
export default async function BatchRun({
  params,
  searchParams,
}: {
  params: Promise<{ club: string; id: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const { club: slug, id } = await params;
  const sp = await searchParams;
  const u = await requireClubUser(slug);
  const batch = await getBatch(u.club.id, id);
  if (!batch) notFound();
  const allowed = (u.member && can(u.member, "academy")) || (batch.coach_id && (await canRunCoach(u, batch.coach_id)));
  if (!allowed) notFound();
  const sessions = batchSessions(batch);
  const past = sessions.filter((d) => d <= u.now.date);
  const date = sp.date && past.includes(sp.date) ? sp.date : defaultSession(past, u.now.date);
  const students = await batchEnrolments(batch.id);
  const att = await attendanceFor(students.map((s) => s.id));
  const marked = new Map(att.filter((a) => a.session_date === date).map((a) => [a.enrolment_id, a.present]));
  const tally = (eid: string) => {
    const mine = att.filter((a) => a.enrolment_id === eid);
    return `${mine.filter((a) => a.present).length} of ${mine.length}`;
  };
  const ended = batch.end_date <= u.now.date || past.length >= sessions.length - 2;

  return (
    <div className="mx-auto max-w-lg">
      <Link href={`/${slug}/club/coach${batch.coach_id ? `?coach=${batch.coach_id}` : ""}`} className="text-sm text-neutral-600">← My coaching</Link>
      <h1 className="mt-2 text-xl font-semibold">{batch.name}</h1>
      <p className="text-sm text-neutral-600">
        {daysLabel(batch.days)} {formatTime(batch.start_time)}–{formatTime(batch.end_time)} · {formatDate(batch.start_date)} to {formatDate(batch.end_date)}
      </p>

      <h2 className="mt-5 font-semibold">Attendance</h2>
      {!date ? (
        <p className="mt-2 text-sm text-neutral-600">The first session is on {formatDate(sessions[0] ?? batch.start_date, "long")}.</p>
      ) : students.length === 0 ? (
        <p className="mt-2 text-sm text-neutral-600">No students yet.</p>
      ) : (
        <>
          <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1">
            {past.slice(-10).reverse().map((d) => (
              <Link
                key={d}
                href={`?date=${d}`}
                className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-sm ${d === date ? "border-brand bg-brand text-white" : "border-neutral-200 bg-white"}`}
              >
                {d === u.now.date ? "Today" : formatDate(d)}
              </Link>
            ))}
          </div>
          <ActionForm key={date} action={saveAttendance.bind(null, slug, batch.id, date)} submit="Save attendance" className="card mt-3 p-4 space-y-3">
            <p className="text-sm text-neutral-600">Tick who came on {formatDate(date, "long")}. Parents of absent juniors get a WhatsApp.</p>
            <ul className="divide-y divide-neutral-100">
              {students.map((s) => (
                <li key={s.id}>
                  <label className="flex items-center gap-3 py-3">
                    <input type="checkbox" name="present" value={s.id} defaultChecked={marked.get(s.id) ?? true} className="h-6 w-6 accent-[var(--brand)]" />
                    <span className="flex-1">{s.student_name}</span>
                    {marked.has(s.id) && <span className="text-xs text-neutral-500">{marked.get(s.id) ? "present" : "absent"}</span>}
                  </label>
                </li>
              ))}
            </ul>
          </ActionForm>
        </>
      )}

      <h2 className="mt-8 font-semibold">Progress notes</h2>
      <p className="mt-1 text-sm text-neutral-600">
        {ended ? "The term is ending: write" : "At the end of term, write"} a short note and a rating for each student. Parents see them in the app.
      </p>
      <ul className="mt-2 space-y-3">
        {students.map((s) => (
          <li key={s.id}>
            <ActionForm action={saveNote.bind(null, slug, s.id)} submit="Save note" quiet className="card space-y-2 p-3">
              <div className="flex items-baseline justify-between">
                <span className="font-medium">{s.student_name}</span>
                <span className="text-xs text-neutral-500">attended {tally(s.id)}</span>
              </div>
              <textarea name="note" rows={2} className="input" defaultValue={s.note ?? ""} placeholder="e.g. Good grip and stance; work on putting distance." aria-label={`Note for ${s.student_name}`} />
              <div className="flex items-center gap-3 text-sm">
                <span className="text-neutral-600">Rating</span>
                {[1, 2, 3, 4, 5].map((n) => (
                  <label key={n} className="flex items-center gap-1">
                    <input type="radio" name="rating" value={n} defaultChecked={s.rating === n} /> {n}
                  </label>
                ))}
              </div>
            </ActionForm>
          </li>
        ))}
      </ul>
    </div>
  );
}
