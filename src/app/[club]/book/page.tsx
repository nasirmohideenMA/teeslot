import Link from "next/link";
import { clubMembers, isStaff, requireMember } from "@/lib/data";
import { guestFeeFor } from "@/lib/rules";
import { formatDate, formatTime } from "@/lib/time";
import BookingForm from "@/components/BookingForm";
import { dayBuggyUse, groupsOf } from "@/lib/booking-data";
import { buggiesFree, greenFeeFor } from "@/lib/booking";

export default async function ConfirmPage({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ date?: string; time?: string; tee?: string; staff?: string }>;
}) {
  const slug = (await params).club;
  const { date = "", time = "", tee = "", staff } = await searchParams;
  const { club, member } = await requireMember(slug);
  const staffMode = staff === "1" && isStaff(member);
  const members = (await clubMembers(club.id)).map((m) => ({ id: m.id, name: m.name, category: m.category }));
  const [groups, use] = await Promise.all([
    staffMode ? [] : groupsOf(club.id, { kind: "regular", ownerId: member.id }),
    club.rules.buggyCount > 0 ? dayBuggyUse(club.id, date) : [],
  ]);
  const buggies =
    club.rules.buggyCount > 0
      ? {
          free18: buggiesFree(club.rules.buggyCount, use, time, 18),
          free9: buggiesFree(club.rules.buggyCount, use, time, 9),
          rate: club.rules.buggyRate,
        }
      : null;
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
        groups={groups}
        buggies={buggies}
        caddieRate={club.rules.caddieRate}
        myGreenFee={staffMode ? 0 : greenFeeFor(club.rules, member.category, date)}
      />
    </div>
  );
}
