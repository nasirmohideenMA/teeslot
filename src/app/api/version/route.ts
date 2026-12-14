// Which build the server is running, so an app left open on a phone can tell a newer version is live.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ build: process.env.BUILD_ID ?? "" }, { headers: { "Cache-Control": "no-store" } });
}
