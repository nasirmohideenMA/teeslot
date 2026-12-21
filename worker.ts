// Worker entry: the Next.js app (built by OpenNext) plus Cloudflare's own timer.
// Cloudflare calls scheduled() every 15 minutes (wrangler.jsonc "triggers"), which runs the app's
// /api/cron route inside the Worker itself. GitHub's schedule (cron.yml) stays as a backup; every job is
// safe to run twice.
// @ts-expect-error: built by `opennextjs-cloudflare build` before wrangler bundles this file
import app from "./.open-next/worker.js";
import { track } from "./src/lib/usage-track";

type Env = { CRON_SECRET?: string; APP_URL?: string; DATABASE_URL?: string; SESSION_SECRET?: string } & Record<string, unknown>;
type Ctx = { waitUntil(p: Promise<unknown>): void };

export default {
  // Every request goes to the app; signed-in use is also counted for the owner's usage report (no database work here).
  async fetch(req: Request, env: Env, ctx: Ctx) {
    const res: Response = await app.fetch(req, env, ctx);
    try {
      return track(req, res, env, ctx);
    } catch {
      return res;
    }
  },
  async scheduled(_event: unknown, env: Env, ctx: Ctx) {
    if (!env.CRON_SECRET) return;
    // The address only shapes links inside reminder messages; APP_URL is set at deploy.
    const base = (env.APP_URL || "https://teeslot.workers.dev").replace(/\/$/, "");
    const req = new Request(`${base}/api/cron?key=${encodeURIComponent(env.CRON_SECRET)}`);
    const run = app.fetch(req, env, ctx).then(async (res: Response) => {
      if (!res.ok) throw new Error(`cron returned ${res.status}: ${(await res.text()).slice(0, 300)}`);
    });
    ctx.waitUntil(run);
    await run;
  },
};
