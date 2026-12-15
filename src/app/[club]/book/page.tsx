import Icon from "@/components/ui/Icon";
import Link from "@/components/ui/Link";
import { redirect } from "next/navigation";
import { clubMembers, isStaff, requireMember } from "@/lib/data";
import { guestFeeFor } from "@/lib/rules";
import { formatDate, formatTime, isClock, isDay } from "@/lib/time";
import BookingForm from "@/components/BookingForm";
import { dayBuggyUse, groupsOf } from "@/lib/booking-data";
import { buggiesFree, greenFeeFor } from "@/lib/booking";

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
  // A tee time is needed: an old or hand-typed link without one goes back to the tee time picker.
  const okDate = isDay(date);
  if (!okDate || !isClock(time) || !club.rules.startTees.includes(tee)) {
    const q = okDate ? `?date=${date}` : "";
    redirect(staffMode ? `/${slug}/staff${q}` : `/${slug}${q}`);
  }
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
  // Players chosen beforehand (from Find a game), up to the group size.
  const wanted = withIds.split(",").filter((id) => id && id !== member.id);
  const initialPlayers = members.filter((m) => wanted.includes(m.id)).slice(0, club.rules.maxPlayers - 1);
  const back = staffMode ? `/${slug}/staff?date=${date}` : `/${slug}/tee-times?date=${date}&tee=${tee}`;

  return (
    <div className="mx-auto max-w-lg">
      <Link href={back} className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-ink"><Icon name="back" className="size-4" />Back</Link>
      <div className="card mt-3 p-4">
        <div className="text-sm text-muted">{formatDate(date, "long")}</div>
        <div className="text-2xl font-semibold">{formatTime(time)}</div>
        <div className="text-sm text-muted">Starting at hole {tee}</div>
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
        initialPlayers={staffMode ? [] : initialPlayers}
      />
    </div>
  );
}
