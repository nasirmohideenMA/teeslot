import Link from "next/link";
import { requirePermission } from "@/lib/data";
import { listCoaches, type Coach } from "@/lib/extras-data";
import { saveCoach } from "@/lib/extras-actions";
import { shareLabel } from "@/lib/extras";
import { formatMoney } from "@/lib/billing";
import { ActionForm } from "@/components/extras/forms";

function CoachFields({ c }: { c?: Coach }) {
  const k = c?.id ?? "new";
  const share = (mode: string | undefined, v: number | undefined) => (v === undefined ? "" : mode === "fixed" ? v / 100 : v);
  return (
    <div className="grid grid-cols-2 gap-3">
      <div>
        <label className="label" htmlFor={`cn-${k}`}>Name</label>
        <input id={`cn-${k}`} name="name" className="input" defaultValue={c?.name} required />
      </div>
      <div>
        <label className="label" htmlFor={`cp-${k}`}>Mobile (for sign-in)</label>
        <input id={`cp-${k}`} name="phone" inputMode="tel" className="input" defaultValue={c?.phone ?? ""} />
      </div>
      <div className="col-span-2">
        <label className="label" htmlFor={`ca-${k}`}>About (shown to members)</label>
        <input id={`ca-${k}`} name="about" className="input" defaultValue={c?.about ?? ""} placeholder="PGA professional, 15 years teaching" />
      </div>
      <div>
        <label className="label" htmlFor={`cm-${k}`}>Lesson length (minutes)</label>
        <input id={`cm-${k}`} name="lessonMinutes" inputMode="numeric" className="input" defaultValue={c?.lesson_minutes ?? 60} />
      </div>
      <div>
        <label className="label" htmlFor={`cf-${k}`}>Lesson fee (₹, before GST)</label>
        <input id={`cf-${k}`} name="lessonFee" inputMode="decimal" className="input" defaultValue={c ? c.lesson_fee / 100 : ""} />
      </div>
      <div>
        <label className="label" htmlFor={`pm-${k}`}>Coach&apos;s share of lessons</label>
        <select id={`pm-${k}`} name="payMode" className="input" defaultValue={c?.pay_mode ?? "percent"}>
          <option value="percent">Percent of each fee</option>
          <option value="fixed">Fixed ₹ per lesson</option>
        </select>
      </div>
      <div>
        <label className="label" htmlFor={`ls-${k}`}>Percent or ₹</label>
        <input id={`ls-${k}`} name="lessonShare" inputMode="decimal" className="input" defaultValue={share(c?.pay_mode, c?.lesson_share)} placeholder="70" />
      </div>
      <div>
        <label className="label" htmlFor={`sm-${k}`}>Share of academy</label>
        <select id={`sm-${k}`} name="sessionMode" className="input" defaultValue={c?.session_mode ?? "fixed"}>
          <option value="fixed">Fixed ₹ per session taken</option>
          <option value="percent">Percent of batch fees</option>
        </select>
      </div>
      <div>
        <label className="label" htmlFor={`ss-${k}`}>Percent or ₹</label>
        <input id={`ss-${k}`} name="sessionShare" inputMode="decimal" className="input" defaultValue={share(c?.session_mode, c?.session_share)} placeholder="500" />
      </div>
      {c && (
        <label className="col-span-2 flex items-center gap-2 text-sm">
          <input type="checkbox" name="active" defaultChecked={c.active} /> Taking bookings
        </label>
      )}
    </div>
  );
}

export default async function Coaches({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ edit?: string }>;
}) {
  const slug = (await params).club;
  const { edit } = await searchParams;
  const { club } = await requirePermission(slug, "academy");
  const coaches = await listCoaches(club.id, true);

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_26rem]">
      <section>
        <Link href={`/${slug}/club`} className="text-sm text-neutral-600">← Club</Link>
        <h1 className="mt-2 text-xl font-semibold">Coaches</h1>
        <p className="mt-1 text-sm text-neutral-600">
          A coach signs in with their mobile number to see their lessons and mark academy attendance.{" "}
          <Link href={`/${slug}/club/coaches/pay`} className="underline">Coach pay statements</Link>
        </p>
        {coaches.length === 0 && <p className="mt-4 text-sm text-neutral-600">No coaches yet.</p>}
        <ul className="mt-4 space-y-3">
          {coaches.map((c) => (
            <li key={c.id} className={`card p-4 ${c.active ? "" : "opacity-60"}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold">{c.name}</span>
                <span className="text-sm text-neutral-500">
                  {c.lesson_minutes} min · {c.lesson_fee ? formatMoney(c.lesson_fee) : "free"}
                  {c.active ? "" : " · not taking bookings"}
                </span>
              </div>
              <p className="text-sm text-neutral-600">
                {c.phone ? `Signs in with ${c.phone}${c.member_id ? " (member login)" : " (non-member login)"}` : "No mobile, cannot sign in"} · lessons{" "}
                {shareLabel(c.pay_mode, c.lesson_share, "lesson")} · academy {shareLabel(c.session_mode, c.session_share, "session")}
              </p>
              <div className="mt-2 flex gap-4 text-sm">
                <Link href={`/${slug}/club/coach?coach=${c.id}`} className="text-brand underline">Calendar and hours</Link>
              </div>
              <details className="mt-2" open={edit === c.id}>
                <summary className="cursor-pointer text-sm text-brand">Edit</summary>
                <ActionForm action={saveCoach.bind(null, slug, c.id)} submit="Save coach" className="mt-2 space-y-3">
                  <CoachFields c={c} />
                </ActionForm>
              </details>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="text-lg font-semibold lg:mt-8">Add a coach</h2>
        <ActionForm action={saveCoach.bind(null, slug, null)} submit="Add coach" className="card mt-2 space-y-3 p-4">
          <CoachFields />
          <p className="text-xs text-neutral-500">Next you will set the coach&apos;s weekly hours.</p>
        </ActionForm>
      </section>
    </div>
  );
}
