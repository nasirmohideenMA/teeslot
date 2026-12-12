import { clubMembers, requireMember } from "@/lib/data";
import { setMemberActive, setPermissions } from "@/lib/actions";
import { PERMISSIONS, type Permission } from "@/lib/permissions";
import Link from "next/link";
import ClubSettingsForm from "@/components/ClubSettingsForm";
import MemberImport from "@/components/MemberImport";
import BillingSettingsForm from "@/components/billing/BillingSettingsForm";
import TeeSetForm from "@/components/scores/TeeSetForm";
import { teeSets } from "@/lib/scores";
import { removeTeeSet } from "@/lib/score-actions";
import BookingSettingsForm from "@/components/booking/BookingSettingsForm";
import { regenerateTvKey } from "@/lib/booking-actions";
import { baseUrl } from "@/lib/booking-data";
import { db } from "@/lib/db";
import TvLinkCard from "@/components/competitions/TvLinkCard";

export default async function AdminPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member } = await requireMember(slug, ["admin"]);
  const [members, tees, [counts]] = await Promise.all([
    clubMembers(club.id, true),
    teeSets(club.id),
    db()`select (select count(*)::int from member_requests where club_id = ${club.id} and status = 'open') as requests,
                (select count(*)::int from standing_requests where club_id = ${club.id} and status = 'pending') as standing`,
  ]);
  const tvUrl = `${await baseUrl()}/${slug}/tv?key=${club.tv_key}`;
  const active = members.filter((m) => m.active).length;

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <section>
        <h1 className="text-xl font-semibold">Club settings</h1>
        <nav className="card mt-3 grid grid-cols-2 gap-px overflow-hidden bg-neutral-100 text-sm">
          {[
            ["/admin/dashboard", "Committee dashboard"],
            ["/admin/applications", "Membership applications"],
            ["/billing/accounts", "Accounts and Tally export"],
            ["/leagues/manage", "Leagues and interclub"],
          ].map(([href, label]) => (
            <Link key={href} href={`/${slug}${href}`} className="bg-white p-3 font-medium hover:bg-neutral-50">
              {label} →
            </Link>
          ))}
        </nav>
        <ClubSettingsForm
          slug={slug}
          club={{ name: club.name, brandColor: club.brand_color, deskPhone: club.desk_phone ?? "" }}
          rules={club.rules}
        />
        <h2 className="mt-8 text-xl font-semibold">Booking extras</h2>
        <div className="card mt-3 divide-y divide-neutral-100 text-sm">
          <Link className="flex justify-between p-3" href={`/${slug}/admin/groups`}>
            <span>Reserved times and groups</span>
            <span className="text-neutral-500">{counts.standing ? `${counts.standing} to approve ›` : "›"}</span>
          </Link>
          <Link className="flex justify-between p-3" href={`/${slug}/admin/requests`}>
            <span>Member requests (changes, data deletion)</span>
            <span className="text-neutral-500">{counts.requests ? `${counts.requests} open ›` : "›"}</span>
          </Link>
          <Link className="flex justify-between p-3" href={`/${slug}/admin/no-shows`}>
            <span>No-shows</span>
            <span className="text-neutral-500">›</span>
          </Link>
          <Link className="flex justify-between p-3" href={`/${slug}/admin/summary`}>
            <span>Monthly summary</span>
            <span className="text-neutral-500">›</span>
          </Link>
          <div className="p-3">
            <div>Clubhouse TV screen (no sign-in needed, keep the link private)</div>
            <a className="mt-1 block break-all text-xs text-brand underline" href={tvUrl} target="_blank" rel="noreferrer">{tvUrl}</a>
            <form action={regenerateTvKey.bind(null, slug)} className="mt-2">
              <button className="btn-quiet">Make a new link (the old one stops working)</button>
            </form>
          </div>
        </div>
        <BookingSettingsForm slug={slug} rules={club.rules} />
        <h2 className="mt-8 text-xl font-semibold">Billing settings</h2>
        <BillingSettingsForm slug={slug} b={club.billing} categories={[...new Set(members.filter((m) => m.role === "member").map((m) => m.category))]} />
        <h2 className="mt-8 text-xl font-semibold">Lessons, academy, range and notices</h2>
        <p className="mt-1 text-sm text-neutral-600">
          <Link href={`/${slug}/club/settings`} className="underline">Lesson cancellation and driving range settings</Link> ·{" "}
          <Link href={`/${slug}/club`} className="underline">Coaches, academy, clubhouse charges and notices</Link>
        </p>
        <h2 className="mt-8 text-xl font-semibold">Course and tees</h2>
        <p className="mt-1 text-sm text-neutral-600">Needed for score entry and handicaps. Add each set of tees from the scorecard.</p>
        {tees.length > 0 && (
          <ul className="card mt-3 divide-y divide-neutral-100">
            {tees.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-2 p-3 text-sm">
                <span>
                  <span className="font-medium">{t.name}</span>
                  <span className="text-neutral-500"> · rating {t.rating} · slope {t.slope} · par {t.par.reduce((a, b) => a + b, 0)}</span>
                </span>
                <form action={removeTeeSet.bind(null, slug, t.id)}>
                  <button className="btn-quiet">Remove</button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3">
          <TeeSetForm slug={slug} />
        </div>
        <h2 className="mt-8 text-xl font-semibold">Course map and GPS</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Mark the tees, greens and hazards of each hole on a satellite map so players get live distances, and set the pace of
          play. <Link href={`/${slug}/admin/course`} className="underline">Open the course map</Link>
        </p>
        <h2 className="mt-8 text-xl font-semibold">Competitions: big-screen leaderboard</h2>
        <TvLinkCard slug={slug} clubId={club.id} />
      </section>
      <section>
        <h2 className="text-xl font-semibold">Members</h2>
        <p className="mt-1 text-sm text-neutral-600">
          {active} active members and staff. <Link href={`/${slug}/admin/messages`} className="underline">See WhatsApp and SMS messages</Link>
        </p>
        <MemberImport slug={slug} />
        <ul className="card mt-4 max-h-[32rem] divide-y divide-neutral-100 overflow-y-auto">
          {members.map((m) => (
            <li key={m.id} className={`flex flex-wrap items-center justify-between gap-2 p-3 text-sm ${m.active ? "" : "text-neutral-400"}`}>
              <div>
                <div className="font-medium">{m.name}</div>
                <div className="text-neutral-500">
                  {m.phone} · {m.category}
                  {m.family_of ? ` · family of ${members.find((x) => x.id === m.family_of)?.name ?? "?"}` : ""}
                  {m.role !== "member" ? ` · ${m.role}` : ""}
                </div>
              </div>
              {m.id !== member.id && (
                <form action={setMemberActive.bind(null, slug, m.id, !m.active)}>
                  <button className="btn-quiet">{m.active ? "Deactivate" : "Reactivate"}</button>
                </form>
              )}
              {m.role === "staff" && m.active && (
                <form action={setPermissions.bind(null, slug, m.id)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className="text-neutral-500">Can use:</span>
                  {(Object.keys(PERMISSIONS) as Permission[]).map((p) => (
                    <label key={p} className="flex items-center gap-1">
                      <input type="checkbox" name={p} defaultChecked={!m.permissions.length || m.permissions.includes(p)} />
                      {PERMISSIONS[p]}
                    </label>
                  ))}
                  <button className="text-brand underline">Save</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
