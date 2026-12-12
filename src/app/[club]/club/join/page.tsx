import Link from "next/link";
import { redirect } from "next/navigation";
import { currentMember } from "@/lib/data";
import { currentVisitor } from "@/lib/extras-data";
import { otpMode } from "@/lib/otp";
import { JoinForm } from "@/components/extras/forms";

/** Sign-up for non-members: parents of juniors and people who want golf lessons. */
export default async function JoinPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member } = await currentMember(slug);
  if (member || (await currentVisitor(slug))) redirect(`/${slug}/club`);
  return (
    <div className="mx-auto max-w-sm pt-6">
      <h1 className="text-2xl font-semibold">Lessons and academy</h1>
      <p className="mt-1 text-neutral-600">
        Not a member of {club.name}? Sign up with your mobile number to book golf lessons or enrol your child in the junior academy.
      </p>
      <JoinForm slug={slug} testMode={otpMode() === "test"} />
      <p className="mt-6 text-sm text-neutral-600">
        Already signed up, or a member? <Link href={`/${slug}/login`} className="text-brand underline">Sign in</Link>
      </p>
    </div>
  );
}
