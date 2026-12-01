import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { readSession } from "@/lib/session";

// The installed app opens here; send signed-in people straight to their club.
export default async function Home() {
  const s = await readSession();
  if (s) {
    const [club] = await db()`select slug from clubs where id = ${s.clubId}`;
    if (club) redirect(`/${club.slug}`);
  }
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 p-6">
      <h1 className="text-3xl font-semibold">TeeSlot</h1>
      <p className="text-neutral-600">Tee time booking for golf clubs. Open your club&apos;s link to sign in.</p>
    </main>
  );
}
