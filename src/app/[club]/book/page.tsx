import Link from "next/link";
import { clubMembers, isStaff, requireMember } from "@/lib/data";
import { guestFeeFor } from "@/lib/rules";
import { formatDate, formatTime } from "@/lib/time";
import BookingForm from "@/components/BookingForm";

export default async function ConfirmPage({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ date?: string; time?: string; tee?: string; staff?: string; with?: string }>;
}) {
  const slug = (await params).club;
  const { date = "", time = "", tee = "", staff, with: withIds = "" } = await searchParams;
  const { club, member } = await requireMember(slug);
  const staffMode = staff === "1" && isStaff(member);
  const members = (await clubMembers(club.id)).map((m) => ({ id: m.id, name: m.name, category: m.category }));
  // Players chosen beforehand (from Find a game), up to the group size.
  const wanted = withIds.split(",").filter((id) => id && id !== member.id);
  const initialPlayers = members.filter((m) => wanted.includes(m.id)).slice(0, club.rules.maxPlayers - 1);
  const back = staffMode ? `/${slug}/staff?date=${date}` : `/${slug}?date=${date}&tee=${tee}`;

  return (
    <div className="mx-auto max-w-lg">
      <Link href={back} className="text-sm text-neutral-600">← Back</Link>
      <div className="card mt-3 p-4">
        <div className="text-sm text-neutral-500">{formatDate(date, "long")}</div>
        <div className="text-2xl font-semibold">{formatTime(time)}</div>
        <div className="text-sm text-neutral-600">Starting at hole {tee}</div>
      </div>
      <BookingForm
        slug={slug}
        date={date}
        time={time}
        tee={tee}
        me={{ id: member.id, name: member.name }}
        members={members}
        maxPlayers={club.rules.maxPlayers}
        maxGuests={club.rules.maxGuests}
        guestFee={guestFeeFor(club.rules, date)}
        staffMode={staffMode}
        initialPlayers={staffMode ? [] : initialPlayers}
      />
    </div>
  );
}
