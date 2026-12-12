import Link from "next/link";
import { requireMember } from "@/lib/data";
import { clubExtras } from "@/lib/extras-data";
import { saveExtras } from "@/lib/extras-actions";
import { ActionForm } from "@/components/extras/forms";

export default async function ExtrasSettings({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club } = await requireMember(slug, ["admin"]);
  const e = await clubExtras(club.id);
  const r = e.range;
  const field = (name: string, label: string, value: string | number, hint?: string) => (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <input id={name} name={name} className="input" defaultValue={value} />
      {hint && <p className="mt-1 text-xs text-neutral-500">{hint}</p>}
    </div>
  );
  return (
    <div className="mx-auto max-w-lg">
      <Link href={`/${slug}/admin`} className="inline-flex min-h-11 items-center text-sm text-muted">← Club settings</Link>
      <h1 className="mt-2">Lesson and range settings</h1>
      <ActionForm action={saveExtras.bind(null, slug)} submit="Save" className="mt-4 space-y-6">
        <section className="card space-y-3 p-4">
          <h2 className="font-semibold">Lessons</h2>
          <div className="grid grid-cols-2 gap-3">
            {field("lessonCancelHours", "Free cancellation until (hours before)", e.lessonCancelHours)}
            {field("lessonWindowDays", "Book up to (days ahead)", e.lessonWindowDays)}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="lateCancelCharged" defaultChecked={e.lateCancelCharged} />
            Charge the full fee for late cancellations
          </label>
          <p className="text-xs text-neutral-500">Each coach&apos;s lesson length and fee are set on the Coaches page.</p>
        </section>
        <section className="card space-y-3 p-4">
          <h2 className="font-semibold">Driving range</h2>
          <div className="grid grid-cols-2 gap-3">
            {field("bays", "Number of bays", r.bays, "0 turns range booking off")}
            {field("slotMin", "Slot length (minutes)", r.slotMin)}
            {field("open", "Opens", r.open)}
            {field("close", "Closes", r.close)}
            {field("slotPrice", "Price per bay per slot (₹)", r.slotPrice)}
            {field("bucketPrice", "Price per bucket (₹)", r.bucketPrice)}
            {field("maxBuckets", "Most buckets per booking", r.maxBuckets)}
            {field("rangeWindowDays", "Members book up to (days ahead)", r.windowDays)}
          </div>
          <p className="text-xs text-neutral-500">Prices are before GST. Members pay on their bill; visitors pay at the desk.</p>
        </section>
      </ActionForm>
    </div>
  );
}
