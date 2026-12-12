import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const cut = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : null);

/** Browsers report a crash here (see ErrorReporter). Stores a short record; never fails loudly. */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const sql = db();
    const [{ n }] = await sql`select count(*)::int n from client_errors where at > now() - interval '1 hour'`;
    if (n < 500) {
      await sql`insert into client_errors (path, message, stack, ua)
        values (${cut(body.path, 300)}, ${cut(body.message, 1000)}, ${cut(body.stack, 4000)}, ${cut(req.headers.get("user-agent"), 300)})`;
    }
  } catch {
    // reporting must never break anything
  }
  return new Response(null, { status: 204 });
}
