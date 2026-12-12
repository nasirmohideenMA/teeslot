import Link from "next/link";
import { requireMember } from "@/lib/data";
import { recentMessages } from "@/lib/notify";

export default async function Messages({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club } = await requireMember(slug, ["admin"]);
  const msgs = await recentMessages(club.id);
  const live = process.env.MESSAGES_MODE === "live";
  return (
    <div className="mx-auto max-w-2xl">
      <Link href={`/${slug}/admin`} className="text-sm text-neutral-600">← Club settings</Link>
      <h1 className="mt-2 text-xl font-semibold">Messages</h1>
      <p className="mt-1 text-sm text-neutral-600">
        {live
          ? "WhatsApp and SMS messages the app has sent."
          : "Test mode: these WhatsApp and SMS messages are not sent to anyone yet. They show what members will get once the club's WhatsApp number is connected."}
      </p>
      <ul className="card mt-4 divide-y divide-neutral-100">
        {msgs.map((m) => (
          <li key={m.id} className="p-3 text-sm">
            <div className="flex justify-between gap-2 text-xs text-neutral-500">
              <span>
                {m.member_name ?? m.phone} · {m.channel === "sms" ? "SMS" : "WhatsApp"} · {m.kind.replace(/_/g, " ")}
              </span>
              <span>{new Date(m.created_at).toLocaleString("en-IN", { timeZone: club.timezone, dateStyle: "medium", timeStyle: "short" })}</span>
            </div>
            <p className="mt-1 whitespace-pre-line">{m.body}</p>
          </li>
        ))}
        {!msgs.length && <li className="p-3 text-sm text-neutral-500">No messages yet.</li>}
      </ul>
    </div>
  );
}
