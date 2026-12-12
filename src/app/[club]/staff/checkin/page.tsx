import Link from "next/link";
import { requirePermission } from "@/lib/data";
import { baseUrl, checkinCode } from "@/lib/booking-data";
import { formatDate } from "@/lib/time";
import QrCode from "@/components/booking/QrCode";
import PrintButton from "@/components/billing/PrintButton";

/** Today's check-in QR code, to print or show on a screen at the clubhouse. It changes every day. */
export default async function CheckinQr({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, now } = await requirePermission(slug, "teesheet");
  const url = `${await baseUrl()}/${slug}/checkin?k=${await checkinCode(club.checkin_key, now.date)}`;
  return (
    <div className="mx-auto max-w-md text-center">
      <div className="mb-3 flex items-center justify-between print:hidden">
        <Link href={`/${slug}/staff`} className="inline-flex min-h-11 items-center text-sm text-muted">← Tee sheet</Link>
        <PrintButton />
      </div>
      <h1 className="text-2xl font-semibold">{club.name}</h1>
      <p className="mt-1 text-lg">Check in for your tee time</p>
      <p className="text-sm text-neutral-600">{formatDate(now.date, "long")} only. A new code is made each day.</p>
      <div className="mt-4 flex justify-center">
        <QrCode text={url} label="Check-in QR code" />
      </div>
      <ol className="mx-auto mt-4 max-w-xs list-decimal space-y-1 pl-5 text-left">
        <li>Open your phone camera and point it at the code.</li>
        <li>Sign in to the club app if asked.</li>
        <li>Tap &quot;Check me in&quot;. You can check in up to {club.rules.checkinBeforeMin} minutes before your tee time.</li>
      </ol>
      <p className="mt-4 break-all text-xs text-neutral-400 print:hidden">{url}</p>
    </div>
  );
}
