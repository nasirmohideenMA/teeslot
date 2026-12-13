import postgres from "postgres";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";

// One connection per request. Cloudflare Workers cannot share sockets between requests,
// so we never keep a global pool. On Supabase use the pooler URL (port 6543).
//
// React's cache() only works while a page renders, not inside server actions or route
// handlers, where every db() call would open a new connection. So the client is kept
// per request using Next's own request store, which exists in pages, actions and routes.
const make = () =>
  postgres(process.env.DATABASE_URL!, {
    max: 3, // opened only when needed; lets queries run while a transaction holds a connection
    // Supabase's pooler (port 6543) hangs when several queries are sent on one connection at once
    // ("pipelining"): the answers never come and the page loads forever. One query at a time per connection.
    max_pipeline: 1,
    query_timeout: 20, // a query that still has no answer after 20 s fails, so the page shows "Try again"
    prepare: false, // required for Supabase's transaction pooler
    idle_timeout: 5,
    // Give up quickly if the database cannot be reached, instead of loading forever.
    connect_timeout: 10,
    fetch_types: false,
  });

const perRequest = new WeakMap<object, postgres.Sql>();

export function db(): postgres.Sql {
  const store = workUnitAsyncStorage.getStore();
  if (!store) return make(); // scripts and tests outside a request
  let sql = perRequest.get(store);
  if (!sql) {
    sql = make();
    perRequest.set(store, sql);
  }
  return sql;
}
