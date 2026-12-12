import Link from "next/link";
import { requireMember } from "@/lib/data";
import { applications, membershipSettings } from "@/lib/membership-data";
import { statusText } from "@/lib/membership";
import { formatDate } from "@/lib/time";
import { MembershipSettingsForm } from "@/components/membership/MembershipButtons";

export default async function Applications({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club } = await requireMember(slug, ["admin"]);
  const [apps, settings] = await Promise.all([applications(club.id), membershipSettings(club.id)]);
  const groups = [
    { title: "Ready for the committee", list: apps.filter((a) => a.status === "committee") },
    { title: "Waiting for proposer or seconder", list: apps.filter((a) => a.status === "sponsors") },
    { title: "Decided", list: apps.filter((a) => a.status === "approved" || a.status === "declined") },
  ];
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
      <section>
        <Link href={`/${slug}/admin`} className="inline-flex min-h-11 items-center text-sm text-muted">← Club settings</Link>
        <h1 className="mt-2">Membership applications</h1>
        <p className="text-sm text-neutral-600">
          The public apply page is <Link href={`/${slug}/apply`} className="underline">/{slug}/apply</Link>. Share it on the club website or WhatsApp.
        </p>
        {groups.map((g) => (
          <div key={g.title} className="mt-5">
            <h2 className="font-semibold">{g.title} ({g.list.length})</h2>
            <ul className="card mt-2 divide-y divide-neutral-100 text-sm">
              {g.list.map((a) => (
                <li key={a.id}>
                  <Link href={`/${slug}/admin/applications/${a.id}`} className="flex justify-between gap-2 p-3 hover:bg-neutral-50">
                    <span>
                      <span className="font-medium">{a.name}</span>
                      <span className="text-neutral-500"> · {a.category} · {formatDate(a.created_at.slice(0, 10))}</span>
                    </span>
                    <span className="text-neutral-600">{statusText(a)}</span>
                  </Link>
                </li>
              ))}
              {!g.list.length && <li className="p-3 text-neutral-500">None.</li>}
            </ul>
          </div>
        ))}
      </section>
      <section>
        <h2 className="font-semibold">Apply page settings</h2>
        <div className="mt-2">
          <MembershipSettingsForm slug={slug} s={settings} />
        </div>
      </section>
    </div>
  );
}
