import { db } from "@/lib/db";
import { runBookingJobs } from "@/lib/jobs/booking";
import { runGpsJobs } from "@/lib/jobs/gps";
import { runExtrasJobs } from "@/lib/jobs/extras";
import { runAccountsJobs } from "@/lib/jobs/accounts";
import { runScoreJobs } from "@/lib/jobs/scores";

export const dynamic = "force-dynamic";

// Every scheduled job, run for each club. Other modules add their run<Module>Jobs function to this list.
const JOBS: Record<string, (clubId: string, nowISO: string) => Promise<unknown>> = {
  booking: runBookingJobs,
  gps: runGpsJobs,
  extras: runExtrasJobs,
  accounts: runAccountsJobs,
  scores: runScoreJobs,
};

/** Called every 15 minutes by .github/workflows/cron.yml with ?key=CRON_SECRET. Every job is safe to run twice. */
export async function GET(req: Request) {
  const key = new URL(req.url).searchParams.get("key");
  const secret = process.env.CRON_SECRET;
  if (!secret || key !== secret) return new Response("Unauthorized", { status: 401 });
  const nowISO = new Date().toISOString();
  const clubs = await db()`select id, slug from clubs order by slug`;
  const results: Record<string, Record<string, unknown>> = {};
  for (const c of clubs) {
    results[c.slug] = {};
    for (const [name, run] of Object.entries(JOBS)) {
      try {
        results[c.slug][name] = await run(c.id, nowISO);
      } catch (e) {
        // One failing job must not stop the others.
        console.error(`cron ${name} for ${c.slug} failed`, e);
        results[c.slug][name] = { error: String((e as Error).message ?? e) };
      }
    }
  }
  return Response.json({ ok: true, at: nowISO, results });
}
