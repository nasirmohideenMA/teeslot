import { attendanceFor, familyOf, listBatches, myEnrolments, requireClubUser } from "@/lib/extras-data";
import { enrol } from "@/lib/extras-actions";
import { daysLabel } from "@/lib/extras";
import { formatMoney } from "@/lib/billing";
import { formatDate, formatTime } from "@/lib/time";
import { ActionForm } from "@/components/extras/forms";

export default async function Academy({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const u = await requireClubUser(slug);
  const { club, member, now } = u;
  const [batches, mine, family] = await Promise.all([
    listBatches(club.id, { openFrom: now.date }),
    myEnrolments(club.id, u),
    member ? familyOf(club.id, member) : [],
  ]);
  const att = await attendanceFor(mine.map((e) => e.id));
  const allBatches = await listBatches(club.id, { all: true });
  const batchName = (id: string) => allBatches.find((b) => b.id === id)?.name ?? "Batch";
  const gst = club.billing.gstRate > 0 ? " + GST" : "";

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-xl font-semibold">Academy</h1>
      <p className="mt-1 text-sm text-neutral-600">Coaching in small groups, by term, for juniors and beginners.</p>

      {mine.length > 0 && (
        <>
          <h2 className="mt-6 font-semibold">{member ? "Your family's batches" : "Your children's batches"}</h2>
          <ul className="mt-2 space-y-3">
            {mine.map((e) => {
              const a = att.filter((x) => x.enrolment_id === e.id);
              const absent = a.filter((x) => !x.present);
              return (
                <li key={e.id} className="card p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold">{e.student_name}</span>
                    <span className="text-sm text-neutral-500">{batchName(e.batch_id)}{e.status === "left" ? " (left)" : ""}</span>
                  </div>
                  <p className="mt-1 text-sm text-neutral-600">
                    {a.length ? `Came to ${a.length - absent.length} of ${a.length} sessions.` : "No sessions marked yet."}
                    {absent.length > 0 && ` Missed ${absent.slice(-3).map((x) => formatDate(x.session_date)).join(", ")}.`}
                  </p>
                  {e.note && (
                    <div className="mt-3 rounded-lg bg-neutral-50 p-3 text-sm">
                      <div className="font-medium">
                        Coach&apos;s note{" "}
                        <span className="text-amber-500" aria-label={`${e.rating} out of 5`}>
                          {"★".repeat(e.rating ?? 0)}
                          <span className="text-neutral-300">{"★".repeat(5 - (e.rating ?? 0))}</span>
                        </span>
                      </div>
                      <p className="mt-1 whitespace-pre-line text-neutral-700">{e.note}</p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      <h2 className="mt-6 font-semibold">Batches open for enrolment</h2>
      {batches.length === 0 && <p className="mt-2 text-sm text-neutral-600">No batches are open right now.</p>}
      <ul className="mt-2 space-y-3">
        {batches.map((b) => {
          const left = b.capacity - b.enrolled;
          return (
            <li key={b.id} className="card p-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold">{b.name}</span>
                <span className="text-xs text-neutral-500">{b.level}</span>
              </div>
              <p className="mt-1 text-sm text-neutral-600">
                {daysLabel(b.days)}, {formatTime(b.start_time)}–{formatTime(b.end_time)}
                <br />
                {formatDate(b.start_date)} to {formatDate(b.end_date)}
                {b.coach_name ? ` · Coach ${b.coach_name}` : ""}
                <br />
                {b.fee ? `${formatMoney(b.fee)}${gst} ${b.fee_mode === "term" ? "for the term, paid upfront" : "a month"}` : "Free"} ·{" "}
                {left > 0 ? `${left} ${left === 1 ? "place" : "places"} left` : "Full"}
              </p>
              {left > 0 && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm font-medium text-brand">Enrol</summary>
                  <ActionForm action={enrol.bind(null, slug, b.id)} submit="Enrol" toast className="mt-2 space-y-3">
                    {member ? (
                      <div>
                        <label className="label" htmlFor={`who-${b.id}`}>Who is joining?</label>
                        <select id={`who-${b.id}`} name="memberId" className="input">
                          {family.map((f) => (
                            <option key={f.id} value={f.id}>{f.id === member.id ? `Me (${f.name})` : f.name}</option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <div className="grid grid-cols-[1fr_7rem] gap-2">
                        <div>
                          <label className="label" htmlFor={`name-${b.id}`}>Child&apos;s name</label>
                          <input id={`name-${b.id}`} name="studentName" className="input" required />
                        </div>
                        <div>
                          <label className="label" htmlFor={`yob-${b.id}`}>Year of birth</label>
                          <input id={`yob-${b.id}`} name="birthYear" inputMode="numeric" className="input" placeholder="2014" />
                        </div>
                      </div>
                    )}
                    {b.fee > 0 && (
                      <p className="text-xs text-neutral-500">
                        {member ? "The fee goes on your club bill." : "Pay the fee at the club desk."}
                        {b.fee_mode === "monthly" ? " Billed at the start of each month." : ""}
                      </p>
                    )}
                  </ActionForm>
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
