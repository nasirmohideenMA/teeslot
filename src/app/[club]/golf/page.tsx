import { redirect } from "next/navigation";

/** My golf's summary now lives on Home. Old links (and "Round sent" after Play) land there. */
export default async function MyGolf({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const slug = (await params).club;
  const { saved } = await searchParams;
  redirect(`/${slug}${saved ? "?saved=1" : ""}`);
}
