import postgres from "postgres";
import { cache } from "react";

// One connection per request. Cloudflare Workers cannot share sockets between requests,
// so we never keep a global pool. On Supabase use the pooler URL (port 6543).
export const db = cache(() =>
  postgres(process.env.DATABASE_URL!, {
    max: 1,
    prepare: false, // required for Supabase's transaction pooler
    idle_timeout: 5,
    fetch_types: false,
  }),
);
