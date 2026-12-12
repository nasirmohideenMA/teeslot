import "server-only";
import { db } from "./db";
import { normalizeMembership } from "./membership";
import type { Club } from "./data";

export async function membershipSettings(clubId: string) {
  const [r] = await db()`select membership from clubs where id = ${clubId}`;
  return normalizeMembership(r?.membership);
}

/** Categories someone can apply for: those with fees set in billing, or else the categories members have now. */
export async function applyCategories(club: Club): Promise<string[]> {
  const withFees = Object.keys(club.billing.fees);
  if (withFees.length) return withFees;
  const rows = await db()`select distinct category from members where club_id = ${club.id} and role = 'member' order by category`;
  return rows.map((r) => r.category as string);
}

export type Application = {
  id: string;
  token: string;
  name: string;
  phone: string;
  email: string | null;
  address: string;
  date_of_birth: string | null;
  occupation: string | null;
  category: string;
  proposer_id: string;
  proposer_name: string;
  seconder_id: string;
  seconder_name: string;
  proposer_status: "pending" | "approved" | "declined";
  seconder_status: "pending" | "approved" | "declined";
  status: "sponsors" | "committee" | "approved" | "declined";
  decision_note: string | null;
  member_id: string | null;
  joining_charge_id: string | null;
  created_at: string;
  docs: { id: string; doc_name: string; filename: string; mime: string; size: number }[];
};

const appSelect = (where: ReturnType<ReturnType<typeof db>>) => db()`
  select a.id, a.token, a.name, a.phone, a.email, a.address, to_char(a.date_of_birth, 'YYYY-MM-DD') as date_of_birth, a.occupation,
         a.category, a.proposer_id, p.name as proposer_name, a.seconder_id, s.name as seconder_name, a.proposer_status,
         a.seconder_status, a.status, a.decision_note, a.member_id, a.joining_charge_id, a.created_at::text as created_at,
         coalesce((select json_agg(json_build_object('id', d.id, 'doc_name', d.doc_name, 'filename', d.filename, 'mime', d.mime, 'size', d.size)
                   order by d.created_at) from application_documents d where d.application_id = a.id), '[]') as docs
  from membership_applications a join members p on p.id = a.proposer_id join members s on s.id = a.seconder_id
  where ${where}
  order by a.created_at desc`;

export async function applications(clubId: string): Promise<Application[]> {
  return (await appSelect(db()`a.club_id = ${clubId}`)) as unknown as Application[];
}

export async function getApplication(clubId: string, id: string): Promise<Application | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [a] = await appSelect(db()`a.club_id = ${clubId} and a.id = ${id}`);
  return (a as unknown as Application) ?? null;
}

export async function applicationByToken(clubId: string, token: string): Promise<Application | null> {
  if (!/^[0-9a-f]{32}$/.test(token)) return null;
  const [a] = await appSelect(db()`a.club_id = ${clubId} and a.token = ${token}`);
  return (a as unknown as Application) ?? null;
}

/** Applications where this member is proposer or seconder. */
export async function sponsoredBy(clubId: string, memberId: string): Promise<Application[]> {
  return (await appSelect(
    db()`a.club_id = ${clubId} and (a.proposer_id = ${memberId} or a.seconder_id = ${memberId})`,
  )) as unknown as Application[];
}

export async function sponsorRequests(clubId: string, memberId: string): Promise<number> {
  const [r] = await db()`
    select count(*)::int as n from membership_applications
    where club_id = ${clubId} and status = 'sponsors'
      and ((proposer_id = ${memberId} and proposer_status = 'pending') or (seconder_id = ${memberId} and seconder_status = 'pending'))`;
  return r.n as number;
}
