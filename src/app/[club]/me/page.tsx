import { requireMember } from "@/lib/data";
import { accountOf, getAccount } from "@/lib/ledger";
import { formatMoney } from "@/lib/billing";
import { signOut } from "@/lib/actions";
import { sponsorRequests } from "@/lib/membership-data";
import Avatar from "@/components/booking/Avatar";
import { LinkRow, RowGroup } from "@/components/ui/Rows";

/** Me tab: who I am, my bill, and my personal settings. */
export default async function MePage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member, now } = await requireMember(slug);
  const [{ status }, toSign] = await Promise.all([
    getAccount(club, accountOf(member), now.date),
    sponsorRequests(club.id, member.id),
  ]);
  const bill =
    status.balance > 0 ? (
      <span className={status.overdueDues > 0 ? "font-medium text-red-700" : "font-medium text-ink"}>{formatMoney(status.balance)} due</span>
    ) : status.balance < 0 ? (
      `${formatMoney(-status.balance)} credit`
    ) : (
      "Paid up"
    );
  const c = `/${slug}`;

  return (
    <div className="mx-auto max-w-lg">
      <div className="flex items-center gap-4">
        <Avatar name={member.name} photo={member.photo} size={56} />
        <div className="min-w-0">
          <h1 className="truncate">{member.name}</h1>
          <p className="muted">{member.category}</p>
        </div>
      </div>

      {status.blocked && (
        <a href={`${c}/account`} className="mt-4 block rounded-xl bg-red-50 p-3 text-sm text-red-700">
          Booking is paused until your bill is paid.
        </a>
      )}

      <div className="mt-6 space-y-6">
        <RowGroup>
          <LinkRow href={`${c}/account`} icon="pay" title="My bill" fact={bill} />
          <LinkRow href={`${c}/profile`} icon="user" title="Profile and photo" />
          <LinkRow href={`${c}/groups`} icon="people" title="My groups" />
          {toSign > 0 && <LinkRow href={`${c}/sponsor`} icon="doc" title="Applications to sign" badge={toSign} />}
        </RowGroup>

        <details className="fold card px-4">
          <summary>More</summary>
          <div className="-mx-4 divide-y divide-line border-t border-line">
            <LinkRow href={`${c}/account/autopay`} title="Pay dues automatically" />
            <LinkRow href={`${c}/sponsor`} title="Applications I proposed" />
            <LinkRow href={`${c}/players`} title="Players and handicaps" />
            <LinkRow href={`${c}/privacy`} title="Privacy" />
          </div>
        </details>

        <form action={signOut.bind(null, slug)}>
          <button className="btn-quiet w-full">Sign out</button>
        </form>
      </div>
    </div>
  );
}
