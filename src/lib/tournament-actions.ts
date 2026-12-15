"use server";

import { addLeagueResults, seasonOn } from "./league-data";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type postgres from "postgres";
import { db } from "./db";
import { getClubOr404, requireMember, requirePermission, type Club } from "./data";
import { can } from "./permissions";
import { accountOf, addCharge, creditCharge } from "./ledger";
import { notify, type Outgoing } from "./notify";
import { createOrder, razorpayEnabled, verifySignature } from "./razorpay";
import { paiseFromInput } from "./billing";
import { playingIndexes, teeMap } from "./scores";
import { normalizeRules } from "./rules";
import { courseHandicap, forPlayer } from "./handicap";
import { clubNow, formatDate, formatTime } from "./time";
import type { FormState } from "./actions";
import {
  advance,
  awardPrizes,
  blockSpan,
  buildBracket,
  defaultAllowance,
  groupSizes,
  makeGroups,
  makeTeams,
  ordinal,
  parseDivisions,
  parsePercents,
  playingHandicap,
  prizeStandings,
  PRIZE_LABEL,
  teeTimes,
  viewsFor,
  viewValue,
  leaderboard,
  type Format,
  type PrizeKind,
} from "./tournament";
import { compBoard, compEntries, compGroups, compMatches, compPrizes, getCompetition, newKey, rupees, type Competition } from "./tournaments";

type Sql = postgres.Sql | postgres.TransactionSql;

const paise = (v: FormDataEntryValue | null) => paiseFromInput(v);
const str = (form: FormData, k: string) => String(form.get(k) ?? "").trim();
const tenDigits = (raw: string) => raw.replace(/\D/g, "").slice(-10);
const path = (slug: string, id?: string) => (id ? `/${slug}/competitions/${id}` : `/${slug}/competitions`);

function refresh(slug: string) {
  revalidatePath(`/${slug}`, "layout");
}

async function manageable(slug: string, id: string) {
  const r = await requirePermission(slug, "tournaments");
  const comp = await getCompetition(r.club.id, id);
  if (!comp) redirect(path(slug));
  return { ...r, comp };
}

// ---------- setting up a competition ----------

const MAX_LOGO = 100 * 1024;
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

export async function saveCompetition(slug: string, id: string | null, _: FormState, form: FormData): Promise<FormState> {
  const { club, member, now } = await requirePermission(slug, "tournaments");
  const old = id ? await getCompetition(club.id, id) : null;
  if (id && !old) return { error: "Competition not found." };

  const name = str(form, "name");
  const playDate = str(form, "play_date");
  const format = str(form, "format") as Format;
  const scoring = str(form, "scoring") === "stableford" ? "stableford" : "stroke";
  const teamSize = format === "scramble" ? Math.min(4, Math.max(2, Number(form.get("team_size")) || 4)) : format === "fourball" ? 2 : 1;
  const teeId = str(form, "tee_set_id") || null;
  const allowance = Number(form.get("allowance"));
  const teamPcts = format === "scramble" ? parsePercents(str(form, "team_allowances")) : [];
  const groupSize = Number(form.get("group_size")) || 4;
  const maxField = str(form, "max_field") ? Number(form.get("max_field")) : null;
  const startTime = str(form, "start_time");
  const interval = Number(form.get("interval_min")) || 10;
  const startTee = str(form, "start_tee") || club.rules.startTees[0];
  const divisions = parseDivisions(str(form, "divisions"));

  if (!name) return { error: "Give the competition a name." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(playDate)) return { error: "Choose the day it is played." };
  if (!["individual", "fourball", "scramble", "matchplay"].includes(format)) return { error: "Choose a format." };
  if (format !== "matchplay" && !teeId) return { error: "Choose the tees (add them in Club settings first if there are none)." };
  if (teeId) {
    const [t] = await db()`select 1 from tee_sets where id = ${teeId} and club_id = ${club.id}`;
    if (!t) return { error: "Choose the tees." };
  }
  if (!(allowance >= 0 && allowance <= 100)) return { error: "The handicap allowance is a percentage from 0 to 100." };
  if (format === "scramble" && (!teamPcts || teamPcts.length !== teamSize))
    return { error: `Give ${teamSize} percentages for the scramble, lowest handicap first, e.g. ${defaultAllowance("scramble", teamSize).team.join(", ")}.` };
  if (!(groupSize >= 2 && groupSize <= 5)) return { error: "Group size is 2 to 5 players." };
  if (maxField != null && !(Number.isInteger(maxField) && maxField > 0)) return { error: "Maximum field is a whole number, or leave it empty for no limit." };
  if (!/^\d{2}:\d{2}$/.test(startTime)) return { error: "Choose the first tee time." };
  if (!(interval >= 1 && interval <= 60)) return { error: "Minutes between groups should be 1 to 60." };
  if (!divisions) return { error: 'Write divisions like "A 0-12, B 13-24, C 25-54", or leave it empty.' };

  let logo: Buffer | null | undefined; // undefined = keep
  let logoType: string | null = null;
  const file = form.get("logo");
  if (file && typeof file === "object" && "size" in file && file.size > 0) {
    if (file.size > MAX_LOGO) return { error: "The sponsor logo must be under 100 KB. Try a smaller image." };
    if (!LOGO_TYPES.includes(file.type)) return { error: "The sponsor logo must be a PNG, JPG, WebP or GIF image." };
    logo = Buffer.from(await file.arrayBuffer());
    logoType = file.type;
  } else if (form.get("remove_logo") === "on") logo = null;

  const entryFee = paise(form.get("entry_fee"));
  const visitorFee = paise(form.get("visitor_fee"));
  if (Number.isNaN(entryFee) || Number.isNaN(visitorFee)) return { error: "Enter the entry fees in rupees, e.g. 500 (0 for free)." };
  const v = {
    name,
    play_date: playDate,
    format,
    scoring,
    tee_set_id: teeId,
    allowance,
    team_allowances: teamPcts ?? [],
    team_size: teamSize,
    group_size: groupSize,
    max_field: maxField,
    entry_fee: entryFee,
    visitor_fee: visitorFee,
    open: form.get("open") === "on",
    entries_open: id ? form.get("entries_open") === "on" : true,
    start_time: startTime,
    interval_min: interval,
    shotgun: form.get("shotgun") === "on",
    start_tee: startTee,
    divisions: db().json(divisions as never),
    main_prize_first: str(form, "main_prize_first") === "net" ? "net" : "gross",
    seeding: str(form, "seeding") === "random" ? "random" : "handicap",
    sponsor_name: str(form, "sponsor_name") || null,
    notes: str(form, "notes") || null,
  };
  const sql = db();
  let compId = id;
  if (!id) {
    const [row] = await sql`insert into competitions ${sql({ ...v, club_id: club.id, created_by: member.id })} returning id`;
    compId = row.id as string;
    // Start with the usual prizes; the secretary can change them.
    if (format !== "matchplay") {
      const divs = format === "individual" && divisions.length ? divisions.map((d) => d.name) : [null];
      await sql`insert into comp_prizes (club_id, competition_id, kind, division, place) values (${club.id}, ${compId}, 'gross', null, 1)`;
      for (const d of divs)
        await sql`insert into comp_prizes (club_id, competition_id, kind, division, place) values (${club.id}, ${compId}, 'net', ${d}, 1)`;
    }
  } else {
    await sql`update competitions set ${sql(v)} where id = ${id} and club_id = ${club.id}`;
  }
  if (logo !== undefined)
    await sql`update competitions set sponsor_logo = ${logo}, sponsor_logo_type = ${logo ? logoType : null} where id = ${compId}`;
  if (id && old) {
    const comp = (await getCompetition(club.id, id))!;
    await sql.begin((tx) => promoteWaitlist(tx, club, comp, now.date));
  }
  refresh(slug);
  if (!id) redirect(`${path(slug, compId!)}/manage`);
  return { ok: "Saved." };
}

export async function deleteCompetition(slug: string, id: string) {
  const { club, member, now, comp } = await manageable(slug, id);
  await db().begin(async (tx) => {
    const charges = await tx`select charge_id from comp_entries where competition_id = ${id} and charge_id is not null and status = 'entered'`;
    for (const c of charges) await creditCharge(tx, club, now.date, c.charge_id, `Competition cancelled: ${comp.name}`, member.id);
    if (comp.block_id) await tx`delete from blocks where id = ${comp.block_id}`;
    await tx`delete from competitions where id = ${id} and club_id = ${club.id}`;
  });
  refresh(slug);
  redirect(path(slug));
}

// ---------- entries ----------

async function chargeEntry(tx: Sql, club: Club, today: string, comp: Competition, entryId: string, by?: string) {
  const [e] = await tx`
    select e.id, m.id as member_id, m.family_of from comp_entries e join members m on m.id = e.member_id
    where e.id = ${entryId} and e.charge_id is null`;
  if (!e || comp.entry_fee <= 0) return;
  const chargeId = await addCharge(tx, club, today, {
    accountId: accountOf({ id: e.member_id, family_of: e.family_of }),
    memberId: e.member_id,
    kind: "entry_fee",
    description: `Entry fee: ${comp.name}, ${formatDate(comp.play_date)}`,
    amount: comp.entry_fee,
    dueDate: comp.play_date < today ? today : comp.play_date,
    createdBy: by,
  });
  await tx`update comp_entries set charge_id = ${chargeId} where id = ${entryId}`;
}

/** Move people up from the waiting list while there is room. */
async function promoteWaitlist(tx: Sql, club: Club, comp: Competition, today: string) {
  if (comp.results_published) return;
  const msgs: Outgoing[] = [];
  for (;;) {
    const [{ n }] = await tx`select count(*)::int as n from comp_entries where competition_id = ${comp.id} and status = 'entered'`;
    if (comp.max_field != null && n >= comp.max_field) break;
    const [next] = await tx`
      select id, member_id, phone from comp_entries where competition_id = ${comp.id} and status = 'waitlist'
      order by created_at limit 1 for update`;
    if (!next) break;
    await tx`update comp_entries set status = 'entered' where id = ${next.id}`;
    if (next.member_id) await chargeEntry(tx, club, today, comp, next.id);
    const fee = next.member_id ? comp.entry_fee : comp.visitor_fee;
    msgs.push({
      clubId: club.id,
      memberId: next.member_id,
      phone: next.member_id ? undefined : next.phone,
      kind: "competition_waitlist",
      body:
        `Good news: a place has opened in ${comp.name} on ${formatDate(comp.play_date, "long")} and you are now in.` +
        (fee > 0 ? (next.member_id ? ` The entry fee of ${rupees(fee)} is on your club bill.` : ` Entry fee ${rupees(fee)}.`) : "") +
        ` - ${club.name}`,
    });
  }
  await notify(msgs, tx);
}

async function fieldFull(tx: Sql, comp: Competition) {
  if (comp.max_field == null) return false;
  const [{ n }] = await tx`select count(*)::int as n from comp_entries where competition_id = ${comp.id} and status = 'entered'`;
  return n >= comp.max_field;
}

async function memberIndex(clubId: string, memberId: string) {
  const [c] = await db()`select rules from clubs where id = ${clubId}`;
  return (await playingIndexes(clubId, normalizeRules(c?.rules).handicapSource, [memberId])).get(memberId)?.index ?? null;
}

/** A member taps Enter. */
export async function enterCompetition(slug: string, compId: string): Promise<FormState> {
  const { club, member, now } = await requireMember(slug);
  const sql = db();
  const comp = await getCompetition(club.id, compId, sql);
  if (!comp) return { error: "Competition not found." };
  if (!comp.entries_open || comp.draw_published || comp.play_date < now.date) return { error: "Entries are closed. Please call the desk." };
  const index = await memberIndex(club.id, member.id);
  const res = await sql.begin(async (tx) => {
    await tx`select id from competitions where id = ${comp.id} for update`;
    const [already] = await tx`select 1 from comp_entries where competition_id = ${comp.id} and member_id = ${member.id} and status <> 'withdrawn'`;
    if (already) return { error: "You are already entered." };
    const full = await fieldFull(tx, comp);
    const [e] = await tx`
      insert into comp_entries (club_id, competition_id, member_id, declared_index, status, entered_by)
      values (${club.id}, ${comp.id}, ${member.id}, ${index}, ${full ? "waitlist" : "entered"}, ${member.id}) returning id`;
    if (!full) await chargeEntry(tx, club, now.date, comp, e.id, member.id);
    return {
      ok: full
        ? "The field is full, so you are on the waiting list. We will message you if a place opens."
        : `You're in!${comp.entry_fee > 0 ? ` The entry fee of ${rupees(comp.entry_fee)} is on your bill.` : ""}`,
    };
  });
  refresh(slug);
  return res;
}

/** Withdraw an entry. Members can withdraw themselves until the draw is out; staff any time before results. */
export async function withdrawEntry(slug: string, entryId: string): Promise<FormState> {
  const { club, member, now } = await requireMember(slug);
  const sql = db();
  const [e] = await sql`select competition_id, member_id, status from comp_entries where id = ${entryId} and club_id = ${club.id}`;
  if (!e || e.status === "withdrawn") return { error: "Entry not found." };
  const comp = (await getCompetition(club.id, e.competition_id, sql))!;
  const staff = can(member, "tournaments");
  if (!staff) {
    if (e.member_id !== member.id) return { error: "That isn't your entry." };
    if (comp.draw_published || comp.play_date < now.date) return { error: "The draw is out. Please call the desk to withdraw." };
  }
  if (comp.results_published) return { error: "Results are already published." };
  await sql.begin(async (tx) => {
    const [x] = await tx`
      update comp_entries set status = 'withdrawn', withdrawn_at = now(), group_no = null, team_no = null
      where id = ${entryId} and status <> 'withdrawn' returning charge_id`;
    if (x?.charge_id) await creditCharge(tx, club, now.date, x.charge_id, `Withdrawn from ${comp.name}`, member.id);
    await tx`delete from comp_groups g where g.competition_id = ${comp.id}
      and not exists (select 1 from comp_entries e where e.competition_id = g.competition_id and e.group_no = g.group_no and e.status = 'entered')`;
    await promoteWaitlist(tx, club, comp, now.date);
  });
  refresh(slug);
  return { ok: "Withdrawn." };
}

/** Staff add a late entry: a member, or a non-member with their handicap. Goes straight into the field. */
export async function addLateEntry(slug: string, compId: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member, now, comp } = await manageable(slug, compId);
  if (comp.results_published) return { error: "Results are already published." };
  const memberId = str(form, "member_id");
  if (form.has("member_id") && !memberId) return { error: "Choose a member." };
  try {
    await db().begin(async (tx) => {
      if (memberId) {
        const [m] = await tx`select id from members where id = ${memberId} and club_id = ${club.id} and active`;
        if (!m) throw new Error("Choose a member.");
        const index = await memberIndex(club.id, memberId);
        const [e] = await tx`
          insert into comp_entries (club_id, competition_id, member_id, declared_index, status, entered_by)
          values (${club.id}, ${comp.id}, ${memberId}, ${index}, 'entered', ${member.id}) returning id`;
        await chargeEntry(tx, club, now.date, comp, e.id, member.id);
      } else {
        const v = visitorFields(form);
        if (typeof v === "string") throw new Error(v);
        await tx`
          insert into comp_entries (club_id, competition_id, name, phone, home_club, declared_index, hcp_confirmed, status, entered_by)
          values (${club.id}, ${comp.id}, ${v.name}, ${v.phone}, ${v.homeClub}, ${v.index}, true, 'entered', ${member.id})`;
      }
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { error: "That player is already entered." };
    return { error: (e as Error).message };
  }
  refresh(slug);
  return { ok: "Entry added." };
}

function visitorFields(form: FormData) {
  const name = str(form, "name");
  const phone = tenDigits(str(form, "phone"));
  const homeClub = str(form, "home_club") || null;
  const raw = str(form, "index").replace(/^\+/, "-");
  const index = raw === "" ? null : Number(raw);
  if (!name) return "Enter the player's name.";
  if (phone.length !== 10) return "Enter a 10 digit mobile number.";
  if (index != null && !(Number.isFinite(index) && index >= -10 && index <= 54)) return "Handicap index should be a number from +10 to 54.";
  return { name, phone, homeClub, index: index == null ? null : Math.round(index * 10) / 10 };
}

/** Staff set the handicap index used for this event (blank = back to the club index), and confirm a visitor's. */
export async function setEntryHandicap(slug: string, entryId: string, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requirePermission(slug, "tournaments");
  const raw = str(form, "index").replace(/^\+/, "-");
  const v = raw === "" ? null : Number(raw);
  if (v != null && !(Number.isFinite(v) && v >= -10 && v <= 54)) return { error: "Index from +10 to 54." };
  const [e] = await db()`
    update comp_entries set index_override = ${v == null ? null : Math.round(v * 10) / 10}, hcp_confirmed = true
    where id = ${entryId} and club_id = ${club.id} returning id`;
  if (!e) return { error: "Entry not found." };
  refresh(slug);
  return { ok: "Saved." };
}

export async function markPaid(slug: string, entryId: string, paid: boolean) {
  const { club } = await requirePermission(slug, "tournaments");
  await db()`update comp_entries set paid = ${paid}, paid_method = ${paid ? "desk" : null}
    where id = ${entryId} and club_id = ${club.id} and member_id is null`;
  refresh(slug);
}

// ---------- non-members (public link, no sign-in) ----------

export type VisitorState = { error?: string; ok?: string; entryId?: string; waitlist?: boolean } | undefined;

export async function registerVisitor(slug: string, compId: string, _: VisitorState, form: FormData): Promise<VisitorState> {
  const club = await getClubOr404(slug);
  const comp = await getCompetition(club.id, compId);
  if (!comp || !comp.open) return { error: "This competition is not open to visitors." };
  const today = clubNow(club.timezone).date;
  if (!comp.entries_open || comp.draw_published || comp.play_date < today) return { error: "Entries are closed. Please call the club." };
  const v = visitorFields(form);
  if (typeof v === "string") return { error: v };
  if (v.index == null) return { error: "Enter your handicap index (from your home club or the IGU)." };
  const [isMember] = await db()`select 1 from members where club_id = ${club.id} and phone = ${v.phone} and active`;
  if (isMember) return { error: `This number is a ${club.name} member. Please sign in to the app and tap Enter.` };
  try {
    return await db().begin(async (tx) => {
      await tx`select id from competitions where id = ${comp.id} for update`;
      const full = await fieldFull(tx, comp);
      const [e] = await tx`
        insert into comp_entries (club_id, competition_id, name, phone, home_club, declared_index, hcp_confirmed, status)
        values (${club.id}, ${comp.id}, ${v.name}, ${v.phone}, ${v.homeClub}, ${v.index}, false, ${full ? "waitlist" : "entered"})
        returning id`;
      return { ok: full ? "The field is full, so you are on the waiting list." : "You're entered.", entryId: e.id, waitlist: full };
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { error: "This mobile number is already entered." };
    throw e;
  }
}

export async function startVisitorPayment(slug: string, entryId: string) {
  const club = await getClubOr404(slug);
  if (!razorpayEnabled()) return { error: "Online payment is not set up. Please pay at the desk on the day." };
  const [e] = await db()`
    select e.id, e.name, e.phone, e.paid, c.visitor_fee, c.name as comp from comp_entries e join competitions c on c.id = e.competition_id
    where e.id = ${entryId} and e.club_id = ${club.id} and e.member_id is null and e.status = 'entered'`;
  if (!e || e.paid || e.visitor_fee <= 0) return { error: "Nothing to pay." };
  const order = await createOrder(e.visitor_fee, `${club.slug}-c-${Date.now()}`, { club: club.slug, entry: e.id });
  await db()`update comp_entries set gateway_order_id = ${order.id} where id = ${e.id}`;
  return {
    order: { orderId: order.id, keyId: process.env.RAZORPAY_KEY_ID!, amount: e.visitor_fee as number, name: e.name as string, phone: e.phone as string, club: club.name, comp: e.comp as string },
  };
}

export async function confirmVisitorPayment(
  slug: string,
  entryId: string,
  r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string },
): Promise<FormState> {
  const club = await getClubOr404(slug);
  if (!(await verifySignature(r.razorpay_order_id, r.razorpay_payment_id, r.razorpay_signature)))
    return { error: "We could not confirm this payment. If money was taken, please contact the club." };
  const [e] = await db()`
    update comp_entries set paid = true, paid_method = 'online', payment_ref = ${r.razorpay_payment_id}
    where id = ${entryId} and club_id = ${club.id} and gateway_order_id = ${r.razorpay_order_id} returning id`;
  if (!e) return { error: "Payment not found. Please contact the club." };
  return { ok: "Paid. Thank you, see you on the day!" };
}

// ---------- draw and tee times ----------

/** Put the competition's times on the tee sheet as one block, replacing the old one. */
async function refreshBlock(tx: Sql, comp: Competition) {
  if (comp.block_id) await tx`delete from blocks where id = ${comp.block_id}`;
  const groups = await tx`select to_char(tee_time, 'HH24:MI') as t from comp_groups where competition_id = ${comp.id}`;
  const span = blockSpan(groups.map((g) => g.t as string), comp.interval_min, comp.shotgun);
  let blockId: string | null = null;
  if (span) {
    const [b] = await tx`
      insert into blocks (club_id, play_date, start_time, end_time, start_tee, reason)
      values (${comp.club_id}, ${comp.play_date}, ${span.start}, ${span.end}, ${comp.shotgun ? null : comp.start_tee}, ${comp.name})
      returning id`;
    blockId = b.id;
  }
  await tx`update competitions set block_id = ${blockId} where id = ${comp.id}`;
  return span;
}

/** Group the field by handicap (teams first for team formats), give each group a time, and block the tee sheet. */
export async function makeDraw(slug: string, compId: string): Promise<FormState> {
  const { club, comp } = await manageable(slug, compId);
  if (comp.format === "matchplay") return { error: "Match play uses a bracket, not a draw." };
  if (comp.results_published) return { error: "Results are already published." };
  const [tees, indexes, entries] = await Promise.all([teeMap(club.id), playingIndexes(club.id, club.rules.handicapSource), compEntries(comp.id)]);
  const tee = comp.tee_set_id ? tees.get(comp.tee_set_id) : undefined;
  if (!tee) return { error: "Choose the tees in the competition settings first." };
  const field = entries.filter((e) => e.status === "entered");
  if (!field.length) return { error: "No one has entered yet." };
  // Use each member's latest index (GHIN where the club plays off it, else club).
  for (const e of field) if (e.member_id) e.declared_index = indexes.get(e.member_id)?.index ?? null;
  const idx = (e: (typeof field)[number]) => e.index_override ?? e.declared_index;
  const hcp = (e: (typeof field)[number]) => {
    const i = idx(e);
    return i == null ? 99 : playingHandicap(courseHandicap(i, forPlayer(tee, e.lady)), comp.allowance);
  };

  let groups: { entries: typeof field; teams: number[] }[];
  if (comp.format === "individual") {
    groups = makeGroups(field, hcp, comp.group_size).map((g) => ({ entries: g, teams: g.map(() => 0) }));
  } else {
    const teams = makeTeams(field, hcp, comp.team_size);
    const avg = (t: typeof field) => t.reduce((n, e) => n + hcp(e), 0) / t.length;
    const sorted = teams.map((t, i) => ({ t, no: i + 1 })).sort((a, b) => avg(a.t) - avg(b.t));
    const perGroup = Math.max(1, Math.floor(comp.group_size / comp.team_size));
    groups = [];
    let i = 0;
    for (const n of groupSizes(sorted.length, perGroup)) {
      const part = sorted.slice(i, i + n);
      i += n;
      groups.push({ entries: part.flatMap((x) => x.t), teams: part.flatMap((x) => x.t.map(() => x.no)) });
    }
  }
  const times = teeTimes(groups.length, comp.start_time, comp.interval_min, comp.shotgun, Number(comp.start_tee) || 1);
  const span = await db().begin(async (tx) => {
    await tx`delete from comp_groups where competition_id = ${comp.id}`;
    await tx`update comp_entries set group_no = null, team_no = null where competition_id = ${comp.id}`;
    for (const e of field) if (e.member_id) await tx`update comp_entries set declared_index = ${e.declared_index} where id = ${e.id}`;
    for (const [g, grp] of groups.entries()) {
      await tx`insert into comp_groups (club_id, competition_id, group_no, tee_time, start_hole)
        values (${club.id}, ${comp.id}, ${g + 1}, ${times[g].time}, ${times[g].startHole})`;
      for (const [k, e] of grp.entries.entries())
        await tx`update comp_entries set group_no = ${g + 1}, team_no = ${grp.teams[k] || null} where id = ${e.id}`;
    }
    return refreshBlock(tx, comp);
  });
  const clash = span
    ? await db()`select count(*)::int as n from bookings where club_id = ${club.id} and play_date = ${comp.play_date}
        and status <> 'cancelled' and tee_time >= ${span.start} and tee_time < ${span.end}
        ${comp.shotgun ? db()`` : db()`and start_tee = ${comp.start_tee}`}`
    : [{ n: 0 }];
  refresh(slug);
  return {
    ok:
      `Draw made: ${groups.length} ${groups.length === 1 ? "group" : "groups"}. The tee sheet is blocked ${span ? `${formatTime(span.start)} to ${formatTime(span.end)}` : ""}.` +
      (clash[0].n ? ` Note: ${clash[0].n} existing booking${clash[0].n === 1 ? " is" : "s are"} in that time. Please move them on the tee sheet.` : ""),
  };
}

/** Move a player to another group (or team, in team formats), or to a new one. */
export async function moveEntry(slug: string, compId: string, _: FormState, form: FormData): Promise<FormState> {
  const { comp } = await manageable(slug, compId);
  if (comp.results_published) return { error: "Results are already published." };
  const entryId = str(form, "entry");
  const target = str(form, "to");
  const team = comp.format === "fourball" || comp.format === "scramble";
  await db().begin(async (tx) => {
    const [e] = await tx`select id, group_no from comp_entries where id = ${entryId} and competition_id = ${comp.id} and status = 'entered'`;
    if (!e) return;
    let groupNo: number;
    let teamNo: number | null = null;
    const [{ maxg, maxt }] = await tx`
      select coalesce(max(group_no), 0)::int as maxg, coalesce(max(team_no), 0)::int as maxt
      from comp_entries where competition_id = ${comp.id}`;
    const [{ maxgroup }] = await tx`select coalesce(max(group_no), 0)::int as maxgroup from comp_groups where competition_id = ${comp.id}`;
    if (target === "new") {
      groupNo = Math.max(maxg, maxgroup) + 1;
      if (team) teamNo = maxt + 1;
    } else if (team) {
      teamNo = Number(target);
      const [mate] = await tx`select group_no from comp_entries where competition_id = ${comp.id} and team_no = ${teamNo} and status = 'entered' and id <> ${entryId} limit 1`;
      groupNo = mate?.group_no ?? Math.max(maxg, maxgroup) + 1;
    } else groupNo = Number(target);
    const [g] = await tx`select 1 from comp_groups where competition_id = ${comp.id} and group_no = ${groupNo}`;
    if (!g) {
      const [last] = await tx`select to_char(max(tee_time), 'HH24:MI') as t, count(*)::int as n from comp_groups where competition_id = ${comp.id}`;
      const t = last.t ? teeTimes(last.n + 1, comp.start_time, comp.interval_min, comp.shotgun, Number(comp.start_tee) || 1)[last.n] : teeTimes(1, comp.start_time, comp.interval_min, comp.shotgun, Number(comp.start_tee) || 1)[0];
      await tx`insert into comp_groups (club_id, competition_id, group_no, tee_time, start_hole)
        values (${comp.club_id}, ${comp.id}, ${groupNo}, ${t.time}, ${t.startHole})`;
    }
    await tx`update comp_entries set group_no = ${groupNo}, team_no = ${team ? teamNo : null} where id = ${entryId}`;
    await tx`delete from comp_groups g where g.competition_id = ${comp.id}
      and not exists (select 1 from comp_entries e where e.competition_id = g.competition_id and e.group_no = g.group_no and e.status = 'entered')`;
    await refreshBlock(tx, comp);
  });
  refresh(slug);
  return { ok: "Moved." };
}

/** Change a group's tee time or starting hole. */
export async function setGroupTime(slug: string, compId: string, _: FormState, form: FormData): Promise<FormState> {
  const { comp } = await manageable(slug, compId);
  const time = str(form, "time");
  const hole = Number(form.get("hole"));
  if (!/^\d{2}:\d{2}$/.test(time) || !(hole >= 1 && hole <= 18)) return { error: "Choose a time and a hole from 1 to 18." };
  await db().begin(async (tx) => {
    await tx`update comp_groups set tee_time = ${time}, start_hole = ${hole} where competition_id = ${comp.id} and id = ${str(form, "group")}`;
    await refreshBlock(tx, comp);
  });
  refresh(slug);
  return { ok: "Saved." };
}

export async function publishDraw(slug: string, compId: string): Promise<FormState> {
  const { club, comp } = await manageable(slug, compId);
  const [entries, groups] = await Promise.all([compEntries(comp.id), compGroups(comp.id)]);
  const loose = entries.filter((e) => e.status === "entered" && e.group_no == null);
  if (!groups.length) return { error: "Make the draw first." };
  if (loose.length) return { error: `Put ${loose.map((e) => e.name).join(", ")} in a group first.` };
  const first = !comp.draw_published;
  await db()`update competitions set draw_published_at = now(), entries_open = false where id = ${comp.id}`;
  const byNo = new Map(groups.map((g) => [g.group_no, g]));
  await notify(
    entries
      .filter((e) => e.status === "entered" && e.group_no != null)
      .map((e) => {
        const g = byNo.get(e.group_no!)!;
        const mates = entries.filter((x) => x.group_no === e.group_no && x.id !== e.id && x.status === "entered").map((x) => x.name);
        return {
          clubId: club.id,
          memberId: e.member_id,
          phone: e.member_id ? undefined : (e.phone ?? undefined),
          kind: "competition_draw",
          body:
            `${first ? "" : "Updated: "}${comp.name}, ${formatDate(comp.play_date, "long")}. ` +
            `${comp.shotgun ? `Shotgun start ${formatTime(g.tee_time)}, you start on hole ${g.start_hole}` : `Your tee time is ${formatTime(g.tee_time)} from hole ${g.start_hole}`}` +
            (mates.length ? `, playing with ${mates.join(", ")}` : "") +
            `. - ${club.name}`,
        };
      }),
  );
  refresh(slug);
  return { ok: `Draw published and ${first ? "sent" : "re-sent"} to the players on WhatsApp.` };
}

// ---------- scoring on the day ----------

/** Save one hole for a group. Any player in the group (or staff) can score. Safe to send again. */
export async function saveHole(
  slug: string,
  compId: string,
  groupNo: number,
  hole: number,
  scores: { entryId: string; strokes: number | null }[],
): Promise<{ ok?: true; error?: string }> {
  const { club, member } = await requireMember(slug);
  const sql = db();
  const comp = await getCompetition(club.id, compId, sql);
  if (!comp) return { error: "Competition not found." };
  if (comp.results_published) return { error: "Results are published, so scores are closed." };
  if (!(Number.isInteger(hole) && hole >= 1 && hole <= 18)) return { error: "Bad hole." };
  if (comp.play_date > clubNow(club.timezone).date) return { error: "Scores can be entered on the day of the competition." };
  const staff = can(member, "tournaments");
  const group = await sql`select id, member_id, team_no from comp_entries where competition_id = ${comp.id} and group_no = ${groupNo} and status = 'entered'`;
  const inGroup = group.some((e) => e.member_id === member.id);
  if (!staff && !(inGroup && comp.draw_published)) return { error: "Only players in this group can enter its scores." };
  for (const s of scores) if (s.strokes != null && !(Number.isInteger(s.strokes) && s.strokes >= 1 && s.strokes <= 20)) return { error: "Scores are 1 to 20." };
  await sql.begin(async (tx) => {
    for (const s of scores) {
      const e = group.find((x) => x.id === s.entryId);
      if (!e) continue;
      // A scramble team plays one ball: the score goes on every player in the team.
      const ids = comp.format === "scramble" && e.team_no != null ? group.filter((x) => x.team_no === e.team_no).map((x) => x.id) : [e.id];
      // A changed hole needs the card confirmed again.
      await tx`update comp_entries set card_confirmed_by = null, card_confirmed_at = null where id = any(${ids})
        and exists (select 1 from comp_scores x where x.entry_id = comp_entries.id and x.hole = ${hole}
          and x.strokes is distinct from ${s.strokes}::int)`;
      for (const id of ids) {
        if (s.strokes == null) await tx`delete from comp_scores where entry_id = ${id} and hole = ${hole}`;
        else
          await tx`
            insert into comp_scores (club_id, competition_id, entry_id, hole, strokes, updated_by)
            values (${club.id}, ${comp.id}, ${id}, ${hole}, ${s.strokes}, ${member.id})
            on conflict (entry_id, hole) do update set strokes = excluded.strokes, updated_by = excluded.updated_by, updated_at = now()`;
      }
    }
    if (inGroup) await tx`update comp_groups set scorer_id = ${member.id} where competition_id = ${comp.id} and group_no = ${groupNo} and scorer_id is null`;
  });
  revalidatePath(path(slug, comp.id), "layout");
  return { ok: true };
}

/** A marker in the group (another member playing in it, or tournament staff) confirms a player's finished card. */
export async function confirmCompCard(slug: string, compId: string, entryId: string): Promise<FormState> {
  const { club, member } = await requireMember(slug);
  const sql = db();
  const comp = await getCompetition(club.id, compId, sql);
  if (!comp || comp.results_published) return { error: "Scores are closed." };
  const [e] = await sql`select id, member_id, group_no from comp_entries where id = ${entryId} and competition_id = ${comp.id} and status = 'entered'`;
  if (!e) return { error: "Player not found." };
  if (e.member_id === member.id) return { error: "Another player in your group attests your card." };
  const staff = can(member, "tournaments");
  const [mate] = await sql`select 1 from comp_entries where competition_id = ${comp.id} and group_no = ${e.group_no}
    and member_id = ${member.id} and status = 'entered'`;
  if (!staff && !mate) return { error: "Only a player in the same group can attest this card." };
  const [{ n }] = await sql`select count(*)::int as n from comp_scores where entry_id = ${entryId}`;
  if (n < 18) return { error: "The card isn't complete yet." };
  await sql`update comp_entries set card_confirmed_by = ${member.id}, card_confirmed_at = now() where id = ${entryId}`;
  revalidatePath(path(slug, comp.id), "layout");
  return { ok: "Card attested." };
}

// ---------- prizes and results ----------

export async function addPrize(slug: string, compId: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, comp } = await manageable(slug, compId);
  const kind = str(form, "kind") as PrizeKind;
  if (!(kind in PRIZE_LABEL)) return { error: "Choose the prize." };
  const division = str(form, "division") || null;
  const place = Number(form.get("place")) || 1;
  const hole = str(form, "hole") ? Number(form.get("hole")) : null;
  if (division && !comp.divisions.some((d) => d.name === division)) return { error: "Choose a division." };
  if (!(place >= 1 && place <= 10)) return { error: "Place is 1 to 10." };
  if (hole != null && !(hole >= 1 && hole <= 18)) return { error: "Hole is 1 to 18." };
  await db()`insert into comp_prizes (club_id, competition_id, kind, division, place, hole)
    values (${club.id}, ${comp.id}, ${kind}, ${division}, ${place}, ${hole})`;
  refresh(slug);
  return { ok: "Prize added." };
}

export async function removePrize(slug: string, compId: string, prizeId: string) {
  const { comp } = await manageable(slug, compId);
  await db()`delete from comp_prizes where id = ${prizeId} and competition_id = ${comp.id}`;
  refresh(slug);
}

/** Longest drive and nearest the pin winners are picked by hand. */
export async function setPrizeWinner(slug: string, compId: string, prizeId: string, form: FormData) {
  const { comp } = await manageable(slug, compId);
  const entry = str(form, "winner") || null;
  await db()`update comp_prizes set winner_entry_id = ${entry} where id = ${prizeId} and competition_id = ${comp.id}
    and kind in ('longest_drive', 'nearest_pin')
    and (${entry}::uuid is null or exists (select 1 from comp_entries e where e.id = ${entry} and e.competition_id = ${comp.id}))`;
  refresh(slug);
}

/**
 * Publish results: pick gross and net winners, put stroke play cards into the scores module
 * as confirmed rounds for handicaps, and send every member a WhatsApp summary (first time only).
 */
export async function publishResults(slug: string, compId: string): Promise<FormState> {
  const { club, comp } = await manageable(slug, compId);
  if (comp.format !== "matchplay" && comp.play_date > clubNow(club.timezone).date) return { error: "Results can be published once the competition has been played." };
  const first = !comp.results_published;
  let summary: string[] = [];
  let rounds = 0;
  let skipped = 0;

  if (comp.format === "matchplay") {
    const ms = await compMatches(comp.id);
    const final = ms.at(-1);
    if (!final?.winner) return { error: "Enter the final's result first." };
    const names = new Map((await compEntries(comp.id, true)).map((e) => [e.id, e.name]));
    const runner = final.winner === final.a ? final.b : final.a;
    summary = [`Winner: ${names.get(final.winner)}${runner ? ` (beat ${names.get(runner)} ${final.result ?? ""})` : ""}`];
    await db()`update competitions set results_published_at = coalesce(results_published_at, now()) where id = ${comp.id}`;
  } else {
    const { tee, field } = await compBoard(comp);
    if (!tee) return { error: "Choose the tees first." };
    if (!field.some((c) => c.result.thru === 18)) return { error: "No full cards yet." };
    const prizes = await compPrizes(comp.id);
    const auto = prizes.filter((p) => p.kind === "gross" || p.kind === "net");
    const winners = awardPrizes(
      auto.map((p) => ({ id: p.id, kind: p.kind, division: p.division, place: p.place })),
      (kind, division) => prizeStandings(field, comp, kind, division),
      comp.main_prize_first,
    );
    const [main, gross] = viewsFor(comp.format, comp.scoring);
    const byId = new Map(field.map((c) => [c.id, c]));
    const entries = await compEntries(comp.id);

    await db().begin(async (tx) => {
      for (const p of auto) await tx`update comp_prizes set winner_entry_id = ${winners.get(p.id) ?? null} where id = ${p.id}`;
      await tx`update competitions set results_published_at = coalesce(results_published_at, now()), entries_open = false where id = ${comp.id}`;
      // Individual stroke play cards count for handicaps.
      if (comp.format === "individual" && comp.scoring === "stroke") {
        for (const c of field) {
          const e = entries.find((x) => x.id === c.id)!;
          if (!e.member_id || e.round_id || c.result.thru !== 18) continue;
          // Only a card its marker confirmed counts for the handicap.
          const marker = e.card_confirmed_by;
          if (!marker) {
            skipped++;
            continue;
          }
          const [r] = await tx`
            insert into rounds (club_id, member_id, tee_set_id, played_on, start_hole, holes, scores, marker_id, status, confirmed_at)
            values (${club.id}, ${e.member_id}, ${tee.id}, ${comp.play_date}, 1, 18, ${c.result.perHole.gross as number[]}, ${marker}, 'confirmed', now())
            returning id`;
          await tx`update comp_entries set round_id = ${r.id} where id = ${e.id}`;
          rounds++;
        }
      }
    });

    // Individual competitions feed the order of merit when a league season covers the date.
    if (comp.format === "individual" && (await seasonOn(club.id, comp.play_date))) {
      const order = prizeStandings(field, comp, "net", null);
      const rows = order
        .map((id, i) => ({ memberId: entries.find((x) => x.id === id)?.member_id ?? null, position: i + 1 }))
        .filter((r): r is { memberId: string; position: number } => !!r.memberId);
      if (rows.length) await addLeagueResults(club.id, comp.name, comp.play_date, rows);
    }

    const val = (id: string, kind: "gross" | "net") => {
      const r = byId.get(id)!.result;
      const v = kind === "net" ? main : gross;
      return v === "points" || v === "grossPoints" ? `${viewValue(r, v)} pts` : String(v === "net" ? r.net : r.gross);
    };
    for (const p of auto) {
      const w = winners.get(p.id);
      if (w) summary.push(`${PRIZE_LABEL[p.kind]}${p.division ? ` (Division ${p.division})` : ""}${p.place > 1 ? ` ${ordinal(p.place)}` : ""}: ${byId.get(w)!.name} ${val(w, p.kind as "gross" | "net")}`);
    }
    if (!summary.length) {
      const top = leaderboard(field, main)[0];
      if (top) summary.push(`Leader: ${top.item.name} ${val(top.item.id, "net")}`);
    }
  }

  if (first) {
    const members = await db()`select id from members where club_id = ${club.id} and active`;
    const body = `${comp.name} results (${formatDate(comp.play_date)}): ${summary.join("; ")}. Full results in the club app. - ${club.name}`;
    await notify(members.map((m) => ({ clubId: club.id, memberId: m.id as string, kind: "competition_results", body })));
  }
  refresh(slug);
  return {
    ok:
      `Results ${first ? "published and sent to every member on WhatsApp" : "updated"}.` +
      (rounds ? ` ${rounds} card${rounds === 1 ? "" : "s"} added to players' handicap records.` : "") +
      (skipped ? ` ${skipped} card${skipped === 1 ? "" : "s"} not added for handicaps (not attested by a marker).` : ""),
  };
}

// ---------- match play ----------

export async function makeBracket(slug: string, compId: string): Promise<FormState> {
  const { club, comp } = await manageable(slug, compId);
  if (comp.format !== "matchplay") return { error: "Only for match play." };
  const existing = await compMatches(comp.id);
  if (existing.some((m) => m.winner && m.result !== "Bye")) return { error: "Results are already in. The bracket can't be redrawn." };
  const [tees, entries] = await Promise.all([teeMap(club.id), compEntries(comp.id)]);
  const field = entries.filter((e) => e.status === "entered");
  if (field.length < 2) return { error: "At least 2 players are needed." };
  const tee = comp.tee_set_id ? tees.get(comp.tee_set_id) : undefined;
  const hcp = (e: (typeof field)[number]) => {
    const i = e.index_override ?? e.declared_index;
    return i == null ? 999 : tee ? courseHandicap(i, forPlayer(tee, e.lady)) : i;
  };
  const ordered =
    comp.seeding === "random"
      ? field.map((e) => ({ e, r: Math.random() })).sort((a, b) => a.r - b.r).map((x) => x.e)
      : [...field].sort((a, b) => hcp(a) - hcp(b));
  const matches = buildBracket(ordered.map((e) => e.id));
  await db().begin(async (tx) => {
    await tx`delete from comp_matches where competition_id = ${comp.id}`;
    for (const m of matches)
      await tx`insert into comp_matches (club_id, competition_id, round, slot, a_entry_id, b_entry_id, winner_entry_id, result)
        values (${club.id}, ${comp.id}, ${m.round}, ${m.slot}, ${m.a}, ${m.b}, ${m.winner}, ${m.result})`;
    await tx`update competitions set entries_open = false, draw_published_at = coalesce(draw_published_at, now()) where id = ${comp.id}`;
  });
  refresh(slug);
  return { ok: `Bracket made for ${field.length} players.` };
}

export async function recordMatch(slug: string, compId: string, _: FormState, form: FormData): Promise<FormState> {
  const { comp } = await manageable(slug, compId);
  const ms = await compMatches(comp.id);
  const round = Number(form.get("round"));
  const slot = Number(form.get("slot"));
  const winner = str(form, "winner");
  const result = str(form, "result");
  if (!winner || !result) return { error: "Choose the winner and the result." };
  let next;
  try {
    next = advance(ms, round, slot, winner, result);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await saveMatches(comp.id, ms, next);
  refresh(slug);
  return { ok: "Result saved." };
}

export async function clearMatch(slug: string, compId: string, round: number, slot: number): Promise<FormState> {
  const { comp } = await manageable(slug, compId);
  const ms = await compMatches(comp.id);
  const m = ms.find((x) => x.round === round && x.slot === slot);
  const next = ms.find((x) => x.round === round + 1 && x.slot === Math.floor(slot / 2));
  if (!m) return { error: "Match not found." };
  if (next?.winner) return { error: "Clear the next round's result first." };
  const side = slot % 2 === 0 ? "a" : "b";
  const after = ms.map((x) => (x === m ? { ...x, winner: null, result: null } : x === next ? { ...x, [side]: null } : x));
  await saveMatches(comp.id, ms, after);
  refresh(slug);
  return { ok: "Cleared." };
}

type MatchRow = { a: string | null; b: string | null; winner: string | null; result: string | null };
async function saveMatches(compId: string, before: (MatchRow & { id: string })[], after: MatchRow[]) {
  await db().begin(async (tx) => {
    for (const [i, m] of after.entries()) {
      const o = before[i];
      if (o.a === m.a && o.b === m.b && o.winner === m.winner && o.result === m.result) continue;
      await tx`update comp_matches set a_entry_id = ${m.a}, b_entry_id = ${m.b}, winner_entry_id = ${m.winner}, result = ${m.result}
        where id = ${o.id} and competition_id = ${compId}`;
    }
  });
}

// ---------- big-screen link ----------

export async function newTvKey(slug: string) {
  const { club } = await requireMember(slug, ["admin"]);
  await db()`insert into tv_keys (club_id, key) values (${club.id}, ${newKey()})
    on conflict (club_id) do update set key = excluded.key, created_at = now()`;
  refresh(slug);
}
