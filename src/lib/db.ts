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
    max: 2, // opened only when needed; lets a query run while a transaction holds the other connection
    prepare: false, // required for Supabase's transaction pooler
    idle_timeout: 5,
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
