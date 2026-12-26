import { clubMembers, requireMember } from "@/lib/data";
import { setMemberActive, setPermissions } from "@/lib/actions";
import { PERMISSIONS, type Permission } from "@/lib/permissions";
import MemberImport from "@/components/MemberImport";
import Fold from "@/components/ui/Fold";
import { LinkRow, PageHead } from "@/components/ui/Rows";
import { MoreLink, SearchBox, shownCount } from "@/components/ui/Search";
import Link from "@/components/ui/Link";

/** Members and staff: search, add or update from Excel, deactivate, staff permissions. */
export default async function MembersAdmin({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ q?: string; show?: string; n?: string }>;
}) {
  const slug = (await params).club;
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().toLowerCase();
  const show = sp.show === "staff" || sp.show === "inactive" ? sp.show : "all";
  const n = shownCount(sp.n);
  const { club, member } = await requireMember(slug, ["admin"]);
  const members = await clubMembers(club.id, true);
  const byId = new Map(members.map((m) => [m.id, m]));
  const matches = members
    .filter((m) => (show === "staff" ? m.role !== "member" && m.active : show === "inactive" ? !m.active : true))
    .filter((m) => !q || m.name.toLowerCase().includes(q) || m.phone.includes(q) || !!m.club_role?.toLowerCase().includes(q));
  const list = matches.slice(0, n);
  const href = (o: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: sp.q, show: show === "all" ? undefined : show, ...o })) if (v) p.set(k, String(v));
    return `/${slug}/admin/members${p.size ? `?${p}` : ""}`;
  };
  const active = members.filter((m) => m.active).length;

  return (
    <div className="mx-auto max-w-lg">
      <PageHead title="Members and staff" back={{ href: `/${slug}/admin`, label: "Club settings" }} sub={`${active} active`} />

      <Fold title="Add or update members">
        <MemberImport slug={slug} />
      </Fold>

      <div className="mt-5 space-y-3">
        <SearchBox q={sp.q ?? ""} placeholder="Name or mobile" keep={{ show: show === "all" ? undefined : show }} />
        <nav className="seg" aria-label="Filter">
          {(
            [
              ["all", "All"],
              ["staff", "Staff"],
              ["inactive", "Inactive"],
            ] as const
          ).map(([k, label]) => (
            <Link key={k} href={href({ show: k === "all" ? undefined : k, n: undefined })} aria-current={show === k ? "page" : undefined}>
              {label}
            </Link>
          ))}
        </nav>
      </div>

      <ul className="list mt-3">
        {list.map((m) => (
          <li key={m.id} className={m.active ? "" : "text-neutral-400"}>
            <details className="fold group">
              <summary className="!min-h-16 px-4 py-3 !font-normal">
                <span className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand">
                    {initials(m.name)}
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-medium">{m.name}</span>
                      {m.club_role && <span className="pill shrink-0">{m.club_role}</span>}
                    </span>
                    <span className="block truncate text-sm text-muted">
                      {m.phone} · {m.category}
                      {m.role !== "member" ? ` · ${m.role}` : club.play_only && m.full_app ? " · whole app" : ""}
                      {m.active ? "" : " · inactive"}
                    </span>
                  </span>
                </span>
              </summary>
              <div className="space-y-3 border-t border-line bg-canvas/60 px-4 py-4 text-sm">
                {m.family_of && <div className="text-xs text-muted">Family of {byId.get(m.family_of)?.name ?? "?"}</div>}
                {m.active && (
                  <form action={setPermissions.bind(null, slug, m.id)} className="grid grid-cols-2 gap-2">
                    <div className="col-span-2">
                      <label className="label" htmlFor={`role-${m.id}`}>Title shown with the name</label>
                      <input
                        id={`role-${m.id}`}
                        name="clubRole"
                        defaultValue={m.club_role ?? ""}
                        placeholder="e.g. Captain, Treasurer, Coach"
                        maxLength={40}
                        className="input"
                      />
                    </div>
                    <label className="col-span-2 flex min-h-11 items-center gap-2">
                      <input type="checkbox" name="lady" className="size-5 accent-brand" defaultChecked={!!m.lady} />
                      Lady (plays off the ladies&apos; course rating)
                    </label>
                    {club.play_only && m.role === "member" && (
                      <label className="col-span-2 flex min-h-11 items-start gap-2" data-testid="full-app">
                        <input type="hidden" name="whole" value="1" />
                        <input type="checkbox" name="fullApp" className="mt-0.5 size-5 shrink-0 accent-brand" defaultChecked={!!m.full_app} />
                        <span>
                          Sees the whole app
                          <span className="block text-xs text-muted">Members see only Play. Tick for committee members and anyone else who should see everything.</span>
                        </span>
                      </label>
                    )}
                    {m.role === "staff" && (
                      <>
                        <input type="hidden" name="access" value="1" />
                        <p className="col-span-2 mt-1 text-xs text-muted">Can use</p>
                        {(Object.keys(PERMISSIONS) as Permission[]).map((p) => (
                          <label key={p} className="flex min-h-11 items-center gap-2">
                            <input type="checkbox" name={p} className="size-5 accent-brand" defaultChecked={!m.permissions.length || m.permissions.includes(p)} />
                            {PERMISSIONS[p]}
                          </label>
                        ))}
                      </>
                    )}
                    <button className="btn col-span-2">Save</button>
                  </form>
                )}
                {m.id !== member.id && (
                  <form action={setMemberActive.bind(null, slug, m.id, !m.active)}>
                    <button className="btn-quiet w-full">{m.active ? "Deactivate" : "Reactivate"}</button>
                  </form>
                )}
              </div>
            </details>
          </li>
        ))}
        {!list.length && <li className="row text-sm text-muted">No one found.</li>}
      </ul>
      <MoreLink shown={list.length} total={matches.length} href={href({ n: n + 20 })} />
      <div className="mt-6">
        <div className="list">
          <LinkRow href={`/${slug}/admin/messages`} icon="chat" title="Messages sent" />
        </div>
      </div>
    </div>
  );
}

/** Two letters for the round badge: first and last name. */
function initials(name: string) {
  const w = name.trim().split(/\s+/);
  return ((w[0]?.[0] ?? "") + (w.length > 1 ? w[w.length - 1][0] : "")).toUpperCase();
}
