import "server-only";
import type postgres from "postgres";
import { db } from "./db";

type Sql = postgres.Sql | postgres.TransactionSql;

export type Outgoing = {
  clubId: string;
  memberId?: string | null;
  phone?: string;
  channel?: "whatsapp" | "sms";
  kind: string;
  body: string;
};

/**
 * Queue a WhatsApp or SMS message. Until a provider is connected (MESSAGES_MODE=live)
 * nothing leaves the app: the message is stored with status 'test' and shows in
 * Club settings > Messages, so no real member is ever messaged by accident.
 */
export async function notify(msgs: Outgoing | Outgoing[], sql: Sql = db()) {
  const list = (Array.isArray(msgs) ? msgs : [msgs]).filter((m) => m.body.trim());
  if (!list.length) return;
  const live = process.env.MESSAGES_MODE === "live";
  for (const m of list) {
    let phone = m.phone;
    if (!phone && m.memberId) {
      const [row] = await sql`select phone from members where id = ${m.memberId}`;
      phone = row?.phone as string | undefined;
    }
    if (!phone) continue;
    await sql`
      insert into messages (club_id, member_id, phone, channel, kind, body, status)
      values (${m.clubId}, ${m.memberId ?? null}, ${phone}, ${m.channel ?? "whatsapp"}, ${m.kind}, ${m.body}, ${live ? "queued" : "test"})`;
  }
}

export async function recentMessages(clubId: string, limit = 200) {
  return (await db()`
    select m.id, m.phone, m.channel, m.kind, m.body, m.status, m.created_at::text as created_at, x.name as member_name
    from messages m left join members x on x.id = m.member_id
    where m.club_id = ${clubId} order by m.created_at desc limit ${limit}`) as unknown as {
    id: string; phone: string; channel: string; kind: string; body: string; status: string; created_at: string; member_name: string | null;
  }[];
}
