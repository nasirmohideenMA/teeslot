import { clubMembers, requireMember } from "@/lib/data";
import { setMemberActive } from "@/lib/actions";
import ClubSettingsForm from "@/components/ClubSettingsForm";
import MemberImport from "@/components/MemberImport";
import BillingSettingsForm from "@/components/billing/BillingSettingsForm";

export default async function AdminPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member } = await requireMember(slug, ["admin"]);
  const members = await clubMembers(club.id, true);
  const active = members.filter((m) => m.active).length;

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <section>
        <h1 className="text-xl font-semibold">Club settings</h1>
        <ClubSettingsForm
          slug={slug}
          club={{ name: club.name, brandColor: club.brand_color, deskPhone: club.desk_phone ?? "" }}
          rules={club.rules}
        />
        <h2 className="mt-8 text-xl font-semibold">Billing settings</h2>
        <BillingSettingsForm slug={slug} b={club.billing} categories={[...new Set(members.filter((m) => m.role === "member").map((m) => m.category))]} />
      </section>
      <section>
        <h2 className="text-xl font-semibold">Members</h2>
        <p className="mt-1 text-sm text-neutral-600">{active} active members and staff.</p>
        <MemberImport slug={slug} />
        <ul className="card mt-4 max-h-[32rem] divide-y divide-neutral-100 overflow-y-auto">
          {members.map((m) => (
            <li key={m.id} className={`flex items-center justify-between gap-2 p-3 text-sm ${m.active ? "" : "text-neutral-400"}`}>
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
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
