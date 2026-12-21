import { redirect } from "next/navigation";
import { currentMember } from "@/lib/data";
import { otpMode } from "@/lib/otp";
import LoginForm from "@/components/LoginForm";
import Link from "@/components/ui/Link";
import { currentVisitor } from "@/lib/extras-data";

export default async function LoginPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member } = await currentMember(slug);
  if (member) redirect(`/${slug}`);
  if (await currentVisitor(slug)) redirect(`/${slug}/club`);
  return (
    <div className="rise mx-auto max-w-sm pt-4">
      {club.logo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`${club.logo}/logo-512.png`}
          alt={`${club.name} logo`}
          width={104}
          height={104}
          className="mx-auto mb-6 size-26 rounded-[1.75rem] shadow-[var(--shadow-raised)] ring-1 ring-black/5"
        />
      )}
      <h1 className={club.logo ? "text-center" : ""}>Sign in</h1>
      <p className={`mt-1.5 text-[0.9375rem] text-muted ${club.logo ? "text-center" : ""}`}>
        Use the mobile number registered with {club.name}.
      </p>
      <div className="card mt-7 p-5">
        <LoginForm slug={slug} testMode={otpMode() === "test"} />
      </div>
      {/* Golfers from other clubs: play here as a guest (name and mobile, Play only). */}
      <Link href={`/${slug}/login/guest`} className="btn-quiet mt-4 min-h-12 w-full" data-testid="play-as-guest">
        Play as guest
      </Link>
      <p className="mt-6 text-center text-sm text-muted">
        Not a member? To book a golf lesson or join the junior academy,{" "}
        <Link href={`/${slug}/club/join`} className="font-medium text-brand underline underline-offset-2">sign up here</Link>.
      </p>
    </div>
  );
}
