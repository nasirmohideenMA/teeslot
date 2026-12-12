// Finds the Supabase connection pooler address that works for this project and prints
// the full DATABASE_URL. Supabase uses one of a few pooler hosts per region.
import postgres from "postgres";

const ref = process.env.SUPABASE_PROJECT_REF;
const password = process.env.SUPABASE_DB_PASSWORD;
const region = process.env.SUPABASE_REGION || "ap-south-1";
if (!ref || !password) {
  console.error("SUPABASE_PROJECT_REF and SUPABASE_DB_PASSWORD are needed.");
  process.exit(1);
}

const hosts = [`aws-1-${region}.pooler.supabase.com`, `aws-0-${region}.pooler.supabase.com`];
for (const host of hosts) {
  const url = `postgres://postgres.${ref}:${encodeURIComponent(password)}@${host}:6543/postgres`;
  const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 10 });
  try {
    await sql`select 1 from clubs limit 1`;
    await sql.end();
    process.stdout.write(url);
    process.exit(0);
  } catch (e) {
    console.error(`${host}: ${e.message}`);
    await sql.end({ timeout: 1 }).catch(() => {});
  }
}
console.error("Could not connect to the database. Check the SUPABASE_DB_PASSWORD secret.");
process.exit(1);
