import { notFound, redirect } from "next/navigation";
import { currentMember } from "@/lib/data";
import { getCompetition, rupees } from "@/lib/tournaments";
import { formatName } from "@/lib/tournament";
import { razorpayEnabled } from "@/lib/razorpay";
import { clubNow, formatDate, formatTime } from "@/lib/time";
import VisitorForm from "@/components/competitions/VisitorForm";
import Sponsor from "@/components/competitions/Sponsor";

/** Public page for non-members to enter an open competition. No sign-in. */
export default async function RegisterPage({ params }: { params: Promise<{ club: string; id: string }> }) {
  const { club: slug, id } = await params;
  const { club, member } = await currentMember(slug);
  const comp = await getCompetition(club.id, id);
  if (!comp || !comp.open) notFound();
  // Members enter from the competition page, onto their club bill.
  if (member) redirect(`/${slug}/competitions/${comp.id}`);
  const today = clubNow(club.timezone).date;
  const closed = !comp.entries_open || comp.draw_published || comp.play_date < today;
  const full = comp.max_field != null && comp.entered >= comp.max_field;
  const base = `/${slug}/competitions/${comp.id}`;
  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div>
        <h1>{comp.name}</h1>
        <p className="text-sm text-neutral-600">
          {club.name} · {formatDate(comp.play_date, "long")} · {formatName(comp.format, comp.scoring, comp.team_size)} ·{" "}
          {comp.shotgun ? `shotgun ${formatTime(comp.start_time)}` : `from ${formatTime(comp.start_time)}`}
        </p>
      </div>
      {(comp.sponsor_name || comp.has_logo) && <Sponsor base={base} name={comp.sponsor_name} logo={comp.has_logo} />}
      <p className="text-sm">
        Entry for non-members: <strong>{comp.visitor_fee > 0 ? rupees(comp.visitor_fee) : "free"}</strong>
        {full && !closed && " · The field is full: new entries go on the waiting list."}
      </p>
      {comp.notes && <p className="whitespace-pre-line text-sm text-neutral-600">{comp.notes}</p>}
      {closed ? (
        <p className="card p-4">Entries are closed. {club.desk_phone ? `Please call the club on ${club.desk_phone}.` : "Please call the club."}</p>
      ) : (
        <VisitorForm slug={slug} compId={comp.id} fee={comp.visitor_fee} online={razorpayEnabled()} full={full} />
      )}
      <p className="text-xs text-neutral-500">Members: sign in to the club app and tap Enter instead.</p>
    </div>
  );
}
