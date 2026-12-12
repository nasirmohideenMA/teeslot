import Link from "next/link";
import { requireMember } from "@/lib/data";
import { db } from "@/lib/db";
import { ChangeRequestForm, DeleteRequest, ProfileForm } from "@/components/booking/ProfileForms";

export default async function ProfilePage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member } = await requireMember(slug);
  const open = await db()`select kind, details from member_requests where member_id = ${member.id} and status = 'open' order by created_at`;
  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-xl font-semibold">My profile</h1>
      <ProfileForm slug={slug} name={member.name} photo={member.photo} email={member.email ?? ""} showPhone={member.show_phone} />

      <div className="card mt-4 p-4 text-sm">
        <div className="font-medium">{member.name}</div>
        <div className="text-neutral-600">{member.phone} · {member.category}</div>
        <p className="mt-2 text-neutral-600">Your name, mobile number and category are kept by the club. To change them, ask the club:</p>
        {open.filter((r) => r.kind === "change").map((r, i) => (
          <p key={i} className="mt-2 rounded-lg bg-neutral-100 p-2">Sent: &quot;{r.details}&quot;</p>
        ))}
        <ChangeRequestForm slug={slug} />
      </div>

      <Link href={`/${slug}/bag`} className="card mt-4 flex items-center justify-between p-4 text-sm">
        <span><span className="font-medium">My bag</span><span className="block text-neutral-600">Your clubs and distances, for suggested clubs on the course map.</span></span>
        <span aria-hidden>›</span>
      </Link>

      <div className="card mt-4 space-y-2 p-4 text-sm">
        <div className="font-medium">Your data</div>
        <p className="text-neutral-600">
          Read <Link href={`/${slug}/privacy`} className="text-brand underline">how {club.name} uses your data</Link>.
        </p>
        <DeleteRequest slug={slug} pending={open.some((r) => r.kind === "delete")} />
      </div>
    </div>
  );
}
