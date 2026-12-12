// Prints the app's workers.dev address, e.g. https://teeslot.example.workers.dev
// Uses CLOUDFLARE_API_TOKEN (and CLOUDFLARE_ACCOUNT_ID if set). Used by the Deploy and Cron workflows.
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!token) throw new Error("CLOUDFLARE_API_TOKEN is needed.");
const api = async (path) => {
  const r = await fetch(`https://api.cloudflare.com/client/v4${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const j = await r.json();
  if (!j.success) throw new Error(`${path}: ${JSON.stringify(j.errors)}`);
  return j.result;
};
let account = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!account) account = (await api("/accounts"))[0]?.id;
const { subdomain } = await api(`/accounts/${account}/workers/subdomain`);
console.log(`https://teeslot.${subdomain}.workers.dev`);
