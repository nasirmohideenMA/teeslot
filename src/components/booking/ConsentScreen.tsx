import { acceptConsent } from "@/lib/booking-actions";
import { signOut } from "@/lib/actions";
import PrivacyText from "./PrivacyText";

/** Shown once, at first sign-in, before anything else. */
export default function ConsentScreen({ slug, club }: { slug: string; club: string }) {
  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-xl font-semibold">Before you start</h1>
      <p className="mt-1 text-neutral-600">Please read how {club} uses your personal data.</p>
      <div className="card mt-3 max-h-[55dvh] overflow-y-auto p-4">
        <PrivacyText club={club} />
      </div>
      <form action={acceptConsent.bind(null, slug)} className="mt-4">
        <button className="btn w-full">I agree, continue</button>
      </form>
      <form action={signOut.bind(null, slug)} className="mt-2">
        <button className="btn-quiet w-full">I don&apos;t agree, sign out</button>
      </form>
    </div>
  );
}
