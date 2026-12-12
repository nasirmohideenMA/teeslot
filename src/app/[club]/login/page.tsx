import { redirect } from "next/navigation";
import { currentMember } from "@/lib/data";
import { otpMode } from "@/lib/otp";
import LoginForm from "@/components/LoginForm";
import Link from "next/link";
import { currentVisitor } from "@/lib/extras-data";

export default async function LoginPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member } = await currentMember(slug);
  if (member) redirect(`/${slug}`);
  if (await currentVisitor(slug)) redirect(`/${slug}/club`);
  return (
    <div className="mx-auto max-w-sm pt-6">
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <p className="mt-1 text-neutral-600">Use the mobile number registered with {club.name}.</p>
      <LoginForm slug={slug} testMode={otpMode() === "test"} />
      <p className="mt-6 text-sm text-neutral-600">
        Not a member? To book a golf lesson or join the junior academy,{" "}
        <Link href={`/${slug}/club/join`} className="text-brand underline">sign up here</Link>.
      </p>
    </div>
  );
}
