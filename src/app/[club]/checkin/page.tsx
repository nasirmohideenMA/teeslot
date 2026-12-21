import Link from "@/components/ui/Link";
import { redirect } from "next/navigation";
import { currentMember } from "@/lib/data";
import { checkinCode, todaysBookingFor } from "@/lib/booking-data";
import { checkinState } from "@/lib/booking";
import { clubNow, formatTime } from "@/lib/time";
import CheckinButton from "@/components/booking/CheckinButton";

/** Where the clubhouse QR code points. A signed-in member checks themself in for today's tee time. */
export default async function CheckinPage({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ k?: string }>;
}) {
  const slug = (await params).club;
  const { k = "" } = await searchParams;
  const { club, member } = await currentMember(slug);
  if (member?.play_guest) redirect(`/${slug}/play`); // guests from other clubs only reach Play
  const now = clubNow(club.timezone);
  const valid = k === (await checkinCode(club.checkin_key, now.date));

  if (!member)
    return (
      <div className="mx-auto max-w-sm pt-6 text-center">
        <h1 className="text-2xl font-semibold">Check in</h1>
        <p className="mt-2 text-neutral-600">Please sign in first, then scan the QR code again.</p>
        <Link href={`/${slug}/login`} className="btn mt-4 w-full">Sign in</Link>
      </div>
    );
  if (!valid)
    return (
      <div className="mx-auto max-w-sm pt-6 text-center">
        <h1 className="text-2xl font-semibold">Check in</h1>
        <p className="mt-2 text-neutral-600">This code is not for today. Please scan the QR code at the clubhouse.</p>
      </div>
    );
  const list = await todaysBookingFor(club.id, member.id, now.date);
  const b = list.find((x) => checkinState(club.rules, now, now.date, x.tee_time) === "open") ??
    list.find((x) => checkinState(club.rules, now, now.date, x.tee_time) === "early");

  return (
    <div className="mx-auto max-w-sm pt-6 text-center">
      <h1 className="text-2xl font-semibold">Welcome, {member.name.split(" ")[0]}</h1>
      {!b ? (
        <p className="mt-3 text-neutral-600">You have no tee time to check in for right now. Please see the desk.</p>
      ) : b.arrived ? (
        <p className="mt-3 rounded-lg bg-green-50 p-3 text-green-800">
          You&apos;re checked in for {formatTime(b.tee_time)}, hole {b.start_tee} start. Enjoy your round!
        </p>
      ) : (
        <>
          <p className="mt-3 text-neutral-600">
            Your tee time today: <span className="font-semibold">{formatTime(b.tee_time)}</span>, hole {b.start_tee} start.
          </p>
          <CheckinButton slug={slug} code={k} />
        </>
      )}
    </div>
  );
}
