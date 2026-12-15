import Link from "@/components/ui/Link";
import { requireMember } from "@/lib/data";
import { db } from "@/lib/db";
import Fold from "@/components/ui/Fold";
import { PageHead } from "@/components/ui/Rows";
import { ChangeRequestForm, DeleteRequest, ProfileForm } from "@/components/booking/ProfileForms";

export default async function ProfilePage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member } = await requireMember(slug);
  const open = await db()`select kind, details from member_requests where member_id = ${member.id} and status = 'open' order by created_at`;
  return (
    <div className="mx-auto max-w-lg">
      <PageHead title="Profile" back={{ href: `/${slug}/me`, label: "Me" }} />
      <ProfileForm slug={slug} name={member.name} photo={member.photo} email={member.email ?? ""} showPhone={member.show_phone} />

      <Link href={`/${slug}/bag`} className="card mt-4 flex items-center justify-between p-4 text-sm">
        <span className="font-medium">My bag</span>
        <span aria-hidden>›</span>
      </Link>

      <div className="mt-4 space-y-3 text-sm">
        <Fold title="Change name or mobile">
          <p className="text-muted">
            {member.phone} · {member.category}. The club makes the change.
          </p>
          {open.filter((r) => r.kind === "change").map((r, i) => (
            <p key={i} className="rounded-lg bg-sunken/60 p-2">Sent: &quot;{r.details}&quot;</p>
          ))}
          <ChangeRequestForm slug={slug} />
        </Fold>
        <Fold title="My data">
          <p className="text-muted">
            <Link href={`/${slug}/privacy`} className="text-brand underline">How {club.name} uses your data</Link>
          </p>
          <DeleteRequest slug={slug} pending={open.some((r) => r.kind === "delete")} />
        </Fold>
      </div>
    </div>
  );
}
