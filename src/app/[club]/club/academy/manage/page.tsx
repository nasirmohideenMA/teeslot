import Link from "next/link";
import { requirePermission } from "@/lib/data";
import { batchEnrolments, listBatches, listCoaches, type Batch } from "@/lib/extras-data";
import { billAcademyNow, saveBatch, withdrawEnrolment } from "@/lib/extras-actions";
import { daysLabel, WEEKDAYS } from "@/lib/extras";
import { formatMoney } from "@/lib/billing";
import { formatDate, formatTime } from "@/lib/time";
import { ActionButton, ActionForm } from "@/components/extras/forms";

function BatchFields({ b, coaches }: { b?: Batch; coaches: { id: string; name: string }[] }) {
  const k = b?.id ?? "new";
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="col-span-2">
        <label className="label" htmlFor={`name-${k}`}>Name</label>
        <input id={`name-${k}`} name="name" className="input" defaultValue={b?.name} placeholder="Juniors Saturday" required />
      </div>
      <div>
        <label className="label" htmlFor={`coach-${k}`}>Coach</label>
        <select id={`coach-${k}`} name="coachId" className="input" defaultValue={b?.coach_id ?? ""}>
          <option value="">None yet</option>
          {coaches.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor={`level-${k}`}>For</label>
        <select id={`level-${k}`} name="level" className="input" defaultValue={b?.level ?? "Juniors"}>
          <option>Juniors</option>
          <option>Beginners</option>
          <option>Juniors and beginners</option>
        </select>
      </div>
      <div className="col-span-2">
        <span className="label">Days</span>
        <div className="flex flex-wrap gap-3 text-sm">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <label key={d} className="flex items-center gap-1">
              <input type="checkbox" name="days" value={d} defaultChecked={b?.days.includes(d)} /> {WEEKDAYS[d]}
            </label>
          ))}
        </div>
      </div>
      <div>
        <label className="label" htmlFor={`st-${k}`}>From</label>
        <input id={`st-${k}`} type="time" name="startTime" className="input" defaultValue={b?.start_time ?? "07:00"} />
      </div>
      <div>
        <label className="label" htmlFor={`et-${k}`}>To</label>
        <input id={`et-${k}`} type="time" name="endTime" className="input" defaultValue={b?.end_time ?? "08:30"} />
      </div>
      <div>
        <label className="label" htmlFor={`sd-${k}`}>Term starts</label>
        <input id={`sd-${k}`} type="date" name="startDate" className="input" defaultValue={b?.start_date} required />
      </div>
      <div>
        <label className="label" htmlFor={`ed-${k}`}>Term ends</label>
        <input id={`ed-${k}`} type="date" name="endDate" className="input" defaultValue={b?.end_date} required />
      </div>
      <div>
        <label className="label" htmlFor={`cap-${k}`}>Places</label>
        <input id={`cap-${k}`} name="capacity" inputMode="numeric" className="input" defaultValue={b?.capacity ?? 12} />
      </div>
      <div>
        <label className="label" htmlFor={`fee-${k}`}>Fee (₹, before GST)</label>
        <input id={`fee-${k}`} name="fee" inputMode="decimal" className="input" defaultValue={b ? b.fee / 100 : ""} />
      </div>
      <div className="col-span-2">
        <span className="label">The fee is</span>
        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-1">
            <input type="radio" name="feeMode" value="term" defaultChecked={(b?.fee_mode ?? "term") === "term"} /> for the whole term, paid upfront
          </label>
          <label className="flex items-center gap-1">
            <input type="radio" name="feeMode" value="monthly" defaultChecked={b?.fee_mode === "monthly"} /> per month
          </label>
        </div>
      </div>
      {b && (
        <label className="col-span-2 flex items-center gap-2 text-sm">
          <input type="checkbox" name="active" defaultChecked={b.active} /> Open (untick to hide the batch)
        </label>
      )}
    </div>
  );
}

export default async function ManageAcademy({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club } = await requirePermission(slug, "academy");
  const [batches, coaches] = await Promise.all([listBatches(club.id, { all: true }), listCoaches(club.id)]);
  const rosters = await Promise.all(batches.map((b) => batchEnrolments(b.id)));

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_24rem]">
      <section>
        <Link href={`/${slug}/club`} className="text-sm text-neutral-600">← Club</Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-semibold">Academy batches</h1>
          <ActionButton action={billAcademyNow.bind(null, slug)} label="Bill monthly fees now" />
        </div>
        <p className="mt-1 text-sm text-neutral-600">Monthly fees are billed automatically at the start of each month; term fees when a student enrols.</p>
        {batches.length === 0 && <p className="mt-4 text-sm text-neutral-600">No batches yet. Add the first one.</p>}
        <ul className="mt-4 space-y-4">
          {batches.map((b, i) => (
            <li key={b.id} className={`card p-4 ${b.active ? "" : "opacity-60"}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold">{b.name}</span>
                <span className="text-sm text-neutral-500">{b.enrolled} of {b.capacity} places taken</span>
              </div>
              <p className="text-sm text-neutral-600">
                {b.level} · {daysLabel(b.days)} {formatTime(b.start_time)}–{formatTime(b.end_time)} · {formatDate(b.start_date)} to {formatDate(b.end_date)} ·{" "}
                {b.coach_name ?? "no coach"} · {b.fee ? `${formatMoney(b.fee)} ${b.fee_mode === "term" ? "per term" : "per month"}` : "free"}
              </p>
              <ul className="mt-2 divide-y divide-neutral-100 text-sm">
                {rosters[i].map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span>
                      {e.student_name}
                      <span className="text-neutral-500">
                        {" "}
                        · {e.member_id ? "member" : "non-member"}
                        {e.parent_name ? ` · parent ${e.parent_name} ${e.parent_phone}` : ""}
                      </span>
                    </span>
                    <ActionButton action={withdrawEnrolment.bind(null, slug, e.id)} label="Remove" confirm={`Remove ${e.student_name} from ${b.name}?`} className="text-xs text-red-700 underline" />
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex gap-4 text-sm">
                <Link href={`/${slug}/club/coach/batch/${b.id}`} className="text-brand underline">Attendance and notes</Link>
              </div>
              <details className="mt-2">
                <summary className="cursor-pointer text-sm text-brand">Edit batch</summary>
                <ActionForm action={saveBatch.bind(null, slug, b.id)} submit="Save batch" className="mt-2 space-y-3">
                  <BatchFields b={b} coaches={coaches} />
                </ActionForm>
              </details>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="text-lg font-semibold lg:mt-8">Add a batch</h2>
        <ActionForm action={saveBatch.bind(null, slug, null)} submit="Add batch" reset className="card mt-2 space-y-3 p-4">
          <BatchFields coaches={coaches} />
        </ActionForm>
      </section>
    </div>
  );
}
