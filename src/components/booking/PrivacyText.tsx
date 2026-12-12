/** Plain-English privacy notice, the same for every club using TeeSlot (India, DPDP Act 2023). */
export default function PrivacyText({ club }: { club: string }) {
  return (
    <div className="space-y-3 text-sm leading-relaxed text-neutral-700">
      <p>
        {club} uses TeeSlot to run tee time bookings, the members&apos; directory, scores and club bills. This note explains, in plain
        words, what personal data is kept and what you can do about it, as India&apos;s Digital Personal Data Protection Act, 2023 asks.
      </p>
      <h3 className="font-semibold text-neutral-900">What we keep</h3>
      <ul className="list-disc space-y-1 pl-5">
        <li>Your name, mobile number, membership category and family link, as given to the club.</li>
        <li>Your email and photo, only if you add them.</li>
        <li>Your bookings, the guests you bring, check-ins, no-shows, scores and handicap.</li>
        <li>Your club bills and payments.</li>
        <li>WhatsApp and SMS messages the app sends you (booking confirmations, reminders).</li>
      </ul>
      <h3 className="font-semibold text-neutral-900">Why</h3>
      <p>
        Only to run the club: book tee times, tell you about your bookings, keep the members&apos; directory, work out handicaps and send
        you the club&apos;s bills. We do not sell your data or use it for advertising.
      </p>
      <h3 className="font-semibold text-neutral-900">Who can see it</h3>
      <ul className="list-disc space-y-1 pl-5">
        <li>Other members see your name and photo. They see your mobile number only if you choose to show it.</li>
        <li>Club staff and the secretary see what they need to run the club.</li>
      </ul>
      <h3 className="font-semibold text-neutral-900">Where it is stored</h3>
      <p>
        In India, in a secure database run by Supabase in its Mumbai data centre. The app sends messages through the club&apos;s WhatsApp and
        SMS provider.
      </p>
      <h3 className="font-semibold text-neutral-900">Your choices</h3>
      <ul className="list-disc space-y-1 pl-5">
        <li>Change your photo, email and whether others see your mobile in your Profile.</li>
        <li>Ask the club to correct your name, mobile or category.</li>
        <li>
          Ask for your data to be deleted. The club will remove your name, mobile, email and photo and close your login. Bills and
          payments are kept for as long as tax law requires.
        </li>
      </ul>
      <p>Questions or complaints: please speak to the club secretary, who handles data requests for the club.</p>
    </div>
  );
}
