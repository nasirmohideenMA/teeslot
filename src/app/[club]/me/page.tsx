import Link from "@/components/ui/Link";
import Icon from "@/components/ui/Icon";
import { requireMember } from "@/lib/data";
import { accountOf, getAccount } from "@/lib/ledger";
import { formatMoney } from "@/lib/billing";
import { signOut } from "@/lib/actions";
import { sponsorRequests } from "@/lib/membership-data";
import { handicapOf } from "@/lib/scores";
import { formatIndex } from "@/lib/handicap";
import { memberBag } from "@/lib/course-data";
import { db } from "@/lib/db";
import Avatar from "@/components/booking/Avatar";
import QrCode from "@/components/booking/QrCode";
import { LinkRow } from "@/components/ui/Rows";

type Face = { id: string; name: string; photo: string | null };

/** Me: my membership card, then my groups, bag, family and bill at a glance, then settings. */
export default async function MePage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member, now } = await requireMember(slug);
  const account = accountOf(member);
  const [{ status }, toSign, history, bag, partners, family, mandate] = await Promise.all([
    getAccount(club, account, now.date),
    sponsorRequests(club.id, member.id),
    handicapOf(club.id, member.id),
    memberBag(member.id),
    // Everyone in the regular groups I own or belong to.
    db()`select distinct m.id, m.name, m.photo from player_groups g
           join player_group_members x on x.group_id = g.id
           join members m on m.id = x.member_id and m.active
         where g.club_id = ${club.id} and g.kind = 'regular' and m.id <> ${member.id}
           and (g.owner_id = ${member.id} or exists (select 1 from player_group_members y where y.group_id = g.id and y.member_id = ${member.id}))
         order by m.name` as Promise<unknown> as Promise<Face[]>,
    db()`select id, name, photo from members
         where club_id = ${club.id} and active and (id = ${account} or family_of = ${account}) and id <> ${member.id}
         order by name` as Promise<unknown> as Promise<Face[]>,
    db()`select status from autopay_mandates where account_id = ${account} and status <> 'cancelled' limit 1`.then(
      (r) => (r[0]?.status as string | undefined) ?? null,
    ),
  ]);
  const groupCount = (
    await db()`select count(distinct g.id)::int as n from player_groups g left join player_group_members x on x.group_id = g.id
      where g.club_id = ${club.id} and g.kind = 'regular' and (g.owner_id = ${member.id} or x.member_id = ${member.id})`
  )[0]?.n as number;
  const inBag = bag.filter((b) => b.inBag);
  const memberNo = (member as { member_no?: string | null }).member_no ?? null;
  const rawIndex = (member as { official_index?: string | number | null }).official_index;
  const officialIndex = rawIndex == null ? null : Number(rawIndex);
  const since = member.joined_on.slice(0, 4);
  const due = status.balance > 0;
  const overdue = due && status.overdueDues > 0;
  const c = `/${slug}`;

  return (
    <div className="rise mx-auto max-w-lg space-y-3">
      {/* Membership card: show it at the desk; the code carries the club, member number and name. */}
      <section className="card-hero overflow-hidden p-5" data-testid="member-card">
        <div className="flex items-center gap-2.5">
          {club.logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`${club.logo}/logo-96.png`} alt="" width={28} height={28} className="size-7 rounded-lg ring-1 ring-white/25" />
          )}
          <span className="truncate text-sm font-semibold tracking-wide text-white/85">{club.name}</span>
          <span className="eyebrow ml-auto shrink-0 text-white/60">Member</span>
        </div>
        <div className="mt-4 flex items-end gap-4">
          <div className="min-w-0 flex-1">
            <Link href={`${c}/profile`} className="flex items-center gap-3">
              <Avatar name={member.name} photo={member.photo} size={52} />
              <span className="min-w-0">
                <span className="block truncate text-lg leading-tight font-semibold">{member.name}</span>
                <span className="block truncate text-sm text-white/75">{member.category}</span>
              </span>
            </Link>
            <dl className="mt-4 grid grid-cols-3 gap-2 text-sm">
              <div className="min-w-0">
                <dt className="eyebrow text-white/55">No.</dt>
                <dd className="num truncate font-semibold">{memberNo ?? "–"}</dd>
              </div>
              <div className="min-w-0">
                <dt className="eyebrow text-white/55">Since</dt>
                <dd className="num truncate font-semibold">{since}</dd>
              </div>
              <div className="min-w-0">
                <dt className="eyebrow truncate text-white/55">Club hcp</dt>
                <dd className="num truncate font-semibold">{formatIndex(history.index)}</dd>
              </div>
            </dl>
            {officialIndex != null && (
              <p className="num mt-2 text-sm text-white/75" data-testid="me-index">Handicap Index {formatIndex(officialIndex)}</p>
            )}
          </div>
          <div className="shrink-0 rounded-xl bg-white p-1.5 shadow-[var(--shadow-card)]">
            <QrCode text={[club.name, memberNo ? `Member ${memberNo}` : null, member.name].filter(Boolean).join("\n")} size={84} label="Membership code" />
          </div>
        </div>
      </section>

      {status.blocked && (
        <Link href={`${c}/account`} className="note-error block">
          Booking is paused until your bill is paid.
        </Link>
      )}
      {toSign > 0 && (
        <Link href={`${c}/sponsor`} className="note-warn flex min-h-12 items-center justify-between gap-3 font-medium">
          <span>
            {toSign} {toSign === 1 ? "application" : "applications"} to sign
          </span>
          <Icon name="chevron" className="size-4 shrink-0" />
        </Link>
      )}

      {/* Bill: amount, auto-pay and a way to pay. */}
      <Link href={`${c}/account`} className="card flex items-center gap-4 p-4" data-testid="me-bill">
        <span className="min-w-0 flex-1">
          <span className="eyebrow block text-muted">My bill</span>
          <span className={`num mt-1 block text-2xl leading-none font-semibold tracking-tight ${overdue ? "text-red-700" : ""}`}>
            {formatMoney(Math.abs(status.balance))}
          </span>
          <span className="mt-1.5 block text-sm text-muted">
            {due ? (overdue ? "Overdue" : "Due") : status.balance < 0 ? "In credit" : "Paid up"} · Auto-pay{" "}
            {mandate === "active" ? "on" : mandate === "paused" ? "paused" : mandate === "pending" ? "being set up" : "off"}
          </span>
        </span>
        {due ? <span className="btn btn-sm shrink-0">Pay</span> : <Icon name="chevron" className="chev size-4" />}
      </Link>

      {/* My groups: the people I play with. */}
      <Card title="My groups" fact={groupCount ? `${groupCount} ${groupCount === 1 ? "group" : "groups"}` : null} href={`${c}/groups`} testid="me-groups">
        {partners.length ? <Faces people={partners} /> : <p className="text-sm text-muted">Save your usual players to book them in one tap.</p>}
      </Card>

      {/* My bag: the clubs I carry. */}
      <Card title="My bag" fact={`${inBag.length} of 14`} href={`${c}/bag`} testid="me-bag">
        <div className="flex flex-wrap gap-1.5">
          {inBag.slice(0, 6).map((b) => (
            <span key={b.name} className={`rounded-full px-2.5 py-1 text-xs font-medium ${b.fav ? "bg-brand text-white" : "bg-brand-soft text-brand-dark"}`}>
              {short(b.name)}
            </span>
          ))}
          {inBag.length > 6 && <span className="rounded-full bg-sunken px-2.5 py-1 text-xs font-medium text-muted">+{inBag.length - 6}</span>}
          {!inBag.length && <p className="text-sm text-muted">Tick the clubs you carry for club suggestions on the course.</p>}
        </div>
      </Card>

      {/* Family on my account. */}
      <Card title="Family" fact={family.length ? `${family.length} on your account` : null} href={`${c}/account`} testid="me-family">
        {family.length ? <Faces people={family} names /> : <p className="text-sm text-muted">Just you on this account.</p>}
      </Card>

      <div className="list">
        <LinkRow href={`${c}/profile`} icon="user" title="Profile and photo" />
        <LinkRow href={`${c}/account/autopay`} icon="pay" title="Payments and auto-pay" />
        <LinkRow href={`${c}/privacy`} icon="doc" title="Privacy" />
      </div>

      <form action={signOut.bind(null, slug)} className="pt-2">
        <button className="btn-quiet w-full text-muted">Sign out</button>
      </form>
    </div>
  );
}

/** A full-width card: small title with a key fact, then its content. Opens the full page. */
function Card({ title, fact, href, testid, children }: { title: string; fact: string | null; href: string; testid: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="card block p-4 transition active:scale-[0.99]" data-testid={testid}>
      <span className="mb-3 flex items-center gap-2">
        <span className="eyebrow text-muted">{title}</span>
        {fact && <span className="num text-sm text-muted">· {fact}</span>}
        <Icon name="chevron" className="chev size-4" />
      </span>
      {children}
    </Link>
  );
}

/** Overlapping round photos (or initials), with "+N" for the rest. With names, first names sit under each face. */
function Faces({ people, names }: { people: Face[]; names?: boolean }) {
  const shown = people.slice(0, names ? 5 : 6);
  const more = people.length - shown.length;
  if (names)
    return (
      <span className="flex gap-4">
        {shown.map((p) => (
          <span key={p.id} className="flex w-14 flex-col items-center gap-1 text-center">
            <Avatar name={p.name} photo={p.photo} size={44} />
            <span className="w-full truncate text-xs text-muted">{p.name.split(" ")[0]}</span>
          </span>
        ))}
        {more > 0 && <span className="self-center text-sm font-medium text-muted">+{more}</span>}
      </span>
    );
  return (
    <span className="flex items-center">
      {shown.map((p, i) => (
        <span key={p.id} className={`rounded-full ring-2 ring-white ${i ? "-ml-2.5" : ""}`} title={p.name}>
          <Avatar name={p.name} photo={p.photo} size={40} />
        </span>
      ))}
      {more > 0 && (
        <span className="-ml-2.5 flex size-10 items-center justify-center rounded-full bg-sunken text-xs font-semibold text-muted ring-2 ring-white">+{more}</span>
      )}
      <span className="ml-3 min-w-0 truncate text-sm text-muted">
        {shown.slice(0, 2).map((p) => p.name.split(" ")[0]).join(", ")}
        {people.length > 2 ? ` and ${people.length - 2} more` : ""}
      </span>
    </span>
  );
}

/** Chip text for a club: "Pitching wedge" → "PW", "7 iron" → "7i", "3 wood" → "3w". */
function short(name: string) {
  const n = name.toLowerCase();
  const m = n.match(/^(\d+)\s*(iron|wood|hybrid)$/);
  if (m) return `${m[1]}${m[2][0]}`;
  const map: Record<string, string> = { driver: "Driver", putter: "Putter", hybrid: "Hybrid", "pitching wedge": "PW", "gap wedge": "GW", "sand wedge": "SW", "lob wedge": "LW" };
  return map[n] ?? name;
}
