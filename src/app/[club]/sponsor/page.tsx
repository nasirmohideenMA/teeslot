import Link from "next/link";
import { requireMember } from "@/lib/data";
import { sponsoredBy } from "@/lib/membership-data";
import { statusText } from "@/lib/membership";
import { formatDate } from "@/lib/time";
import { SponsorButtons } from "@/components/membership/MembershipButtons";

/** Membership applications where this member is proposer or seconder. */
export default async function SponsorPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member } = await requireMember(slug);
  const apps = await sponsoredBy(club.id, member.id);
  const mine = (a: (typeof apps)[number]) => (a.proposer_id === member.id ? "proposer" : "seconder");
  const waiting = (a: (typeof apps)[number]) =>
    a.status === "sponsors" && (mine(a) === "proposer" ? a.proposer_status : a.seconder_status) === "pending";

  return (
    <div className="mx-auto max-w-lg">
      <Link href={`/${slug}/account`} className="text-sm text-neutral-600">← My account</Link>
      <h1 className="mt-2 text-xl font-semibold">Membership applications</h1>
      <p className="text-sm text-neutral-600">People who have named you as their proposer or seconder.</p>
      <ul className="mt-4 space-y-3">
        {apps.map((a) => (
          <li key={a.id} className="card space-y-2 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-medium">{a.name}</div>
                <div className="text-sm text-neutral-600">
                  {a.category} · you are the {mine(a)} · {formatDate(a.created_at.slice(0, 10))}
                </div>
                <div className="text-sm text-neutral-500">
                  {a.phone}
                  {a.occupation ? ` · ${a.occupation}` : ""}
                </div>
              </div>
              {!waiting(a) && <span className="shrink-0 text-xs text-neutral-500">{statusText(a)}</span>}
            </div>
            {waiting(a) && <SponsorButtons slug={slug} appId={a.id} />}
          </li>
        ))}
        {!apps.length && <li className="card p-4 text-sm text-neutral-600">Nobody has named you on an application.</li>}
      </ul>
    </div>
  );
}
