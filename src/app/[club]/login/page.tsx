import { redirect } from "next/navigation";
import { currentMember } from "@/lib/data";
import { otpMode } from "@/lib/otp";
import LoginForm from "@/components/LoginForm";

export default async function LoginPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member } = await currentMember(slug);
  if (member) redirect(`/${slug}`);
  return (
    <div className="mx-auto max-w-sm pt-6">
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <p className="mt-1 text-neutral-600">Use the mobile number registered with {club.name}.</p>
      <LoginForm slug={slug} testMode={otpMode() === "test"} />
    </div>
  );
}
