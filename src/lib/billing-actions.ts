"use server";

import { revalidatePath } from "next/cache";
import { db } from "./db";
import { requireMember, requirePermission } from "./data";
import {
  convenienceFee,
  normalizeBilling,
  paiseFromInput,
  parseFees,
  rupeesToPaise,
  type BillingSettings,
} from "./billing";
import { accountOf, addCharge, creditCharge, getAccount, runDues, runInterest } from "./ledger";
import { createOrder, razorpayEnabled, verifySignature } from "./razorpay";
import type { FormState } from "./actions";

async function memberOfClub(clubId: string, id: string) {
  const [m] = await db()`select id, name, category, family_of from members where id = ${id} and club_id = ${clubId}`;
  return m as { id: string; name: string; category: string; family_of: string | null } | undefined;
}

export async function saveBilling(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requireMember(slug, ["admin"]);
  const str = (k: string) => String(form.get(k) ?? "").trim();
  const num = (k: string) => Number(form.get(k));
  const b: BillingSettings = normalizeBilling({
    ...club.billing,
    legalName: str("legalName"),
    gstin: str("gstin").toUpperCase(),
    address: str("address"),
    sacCode: str("sacCode"),
    gstRate: num("gstRate"),
    duesMode: str("duesMode") === "anniversary" ? "anniversary" : "april",
    graceDays: num("graceDays"),
    lateInterestPct: num("lateInterestPct"),
    balanceCap: num("balanceCap"),
    convenienceFeePct: num("convenienceFeePct"),
    fees: parseFees(str("fees")),
  });
  if (b.gstin && !/^[0-9A-Z]{15}$/.test(b.gstin)) return { error: "A GSTIN has 15 letters and numbers." };
  if ([b.gstRate, b.graceDays, b.lateInterestPct, b.balanceCap, b.convenienceFeePct].some((n) => !Number.isFinite(n) || n < 0))
    return { error: "Please check the numbers: none can be negative." };
  await db()`update clubs set billing = ${db().json(b as never)} where id = ${club.id}`;
  revalidatePath(`/${slug}`, "layout");
  return { ok: "Billing settings saved." };
}

/** Desk payment: cash, cheque, UPI or card paid at the club. */
export async function recordPayment(slug: string, accountId: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member } = await requirePermission(slug, "billing");
  const target = await memberOfClub(club.id, accountId);
  if (!target) return { error: "Member not found." };
  const amount = paiseFromInput(form.get("amount"));
  const method = String(form.get("method"));
  if (!(amount > 0)) return { error: "Enter the amount received, in rupees, e.g. 1500." };
  if (!["cash", "cheque", "upi", "card"].includes(method)) return { error: "Choose how it was paid." };
  const reference = String(form.get("reference") ?? "").trim() || null;
  if (method === "cheque" && !reference) return { error: "Add the cheque number." };
  await db()`insert into payments (club_id, account_id, amount, method, reference, recorded_by)
    values (${club.id}, ${accountOf(target)}, ${amount}, ${method}, ${reference}, ${member.id})`;
  revalidatePath(`/${slug}`, "layout");
  return { ok: "Payment recorded." };
}

/** Joining fee or any other one-off charge. */
export async function addManualCharge(slug: string, accountId: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member, now } = await requireMember(slug, ["admin"]);
  const target = await memberOfClub(club.id, accountId);
  if (!target) return { error: "Member not found." };
  const kind = String(form.get("kind")) === "joining" ? "joining" : "other";
  let amount = paiseFromInput(form.get("amount"));
  if (Number.isNaN(amount)) return { error: "Enter the amount in rupees, e.g. 1500." };
  let description = String(form.get("description") ?? "").trim();
  if (kind === "joining") {
    const fee = club.billing.fees[target.category];
    if (!amount && fee) amount = rupeesToPaise(fee.joining);
    description ||= `Joining fee (${target.category})`;
    const [already] = await db()`select 1 from charges c where c.account_id = ${accountOf(target)} and c.member_id = ${target.id}
      and c.kind = 'joining' and not exists (select 1 from charges x where x.credit_for = c.id)`;
    if (already) return { error: "A joining fee is already on this account." };
  }
  if (amount <= 0) return { error: "Enter the amount." };
  if (!description) return { error: "Add a description." };
  await db().begin((tx) =>
    addCharge(tx, club, now.date, { accountId: accountOf(target), memberId: target.id, kind, description, amount, createdBy: member.id }),
  );
  revalidatePath(`/${slug}`, "layout");
  return { ok: "Charge added." };
}

export async function issueCreditNote(slug: string, chargeId: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member, now } = await requireMember(slug, ["admin"]);
  const reason = String(form.get("reason") ?? "").trim();
  if (!reason) return { error: "Add a reason for the credit note." };
  const id = await db().begin((tx) => creditCharge(tx, club, now.date, chargeId, reason, member.id));
  if (!id) return { error: "This invoice was already credited." };
  revalidatePath(`/${slug}`, "layout");
  return { ok: "Credit note issued." };
}

export async function runBilling(slug: string, what: "dues" | "interest"): Promise<FormState> {
  const { club, member, now } = await requireMember(slug, ["admin"]);
  if (what === "dues") {
    const { count, missingFee } = await runDues(club, now.date, member.id);
    revalidatePath(`/${slug}`, "layout");
    return {
      ok:
        `Dues invoiced for ${count} ${count === 1 ? "member" : "members"}.` +
        (missingFee ? ` ${missingFee} skipped because their category has no fee set.` : ""),
    };
  }
  const count = await runInterest(club, now.date, member.id);
  revalidatePath(`/${slug}`, "layout");
  return { ok: club.billing.lateInterestPct ? `Interest added to ${count} accounts.` : "Late interest is off in billing settings." };
}

// ---------- online payment ----------

export type OrderInfo = { orderId: string; keyId: string; amount: number; fee: number; name: string; phone: string; club: string };

export async function startOnlinePayment(slug: string, amountRupees: number): Promise<{ error?: string; order?: OrderInfo }> {
  const { club, member, now } = await requireMember(slug);
  if (!razorpayEnabled()) return { error: "Online payment is not set up yet. Please pay at the club desk." };
  const accountId = accountOf(member);
  const { status } = await getAccount(club, accountId, now.date);
  const amount = rupeesToPaise(amountRupees);
  if (amount < 100) return { error: "Enter an amount of at least ₹1." };
  if (amount > Math.max(status.balance, 0)) return { error: "That is more than you owe." };
  const fee = convenienceFee(amount, club.billing);
  const order = await createOrder(amount + fee, `${club.slug}-${Date.now()}`, { club: club.slug, account: accountId });
  await db()`insert into payments (club_id, account_id, amount, fee, method, status, gateway_order_id, recorded_by)
    values (${club.id}, ${accountId}, ${amount}, ${fee}, 'online', 'pending', ${order.id}, ${member.id})`;
  return {
    order: { orderId: order.id, keyId: process.env.RAZORPAY_KEY_ID!, amount, fee, name: member.name, phone: member.phone, club: club.name },
  };
}

export async function confirmOnlinePayment(
  slug: string,
  r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string },
): Promise<FormState> {
  const { club, member } = await requireMember(slug);
  if (!(await verifySignature(r.razorpay_order_id, r.razorpay_payment_id, r.razorpay_signature)))
    return { error: "We could not confirm this payment. If money was taken, please contact the desk." };
  const [p] = await db()`
    update payments set status = 'paid', reference = ${r.razorpay_payment_id}
    where gateway_order_id = ${r.razorpay_order_id} and club_id = ${club.id} and account_id = ${accountOf(member)}
    returning id`;
  if (!p) return { error: "Payment not found. Please contact the desk." };
  revalidatePath(`/${slug}`, "layout");
  return { ok: "Payment received. Thank you!" };
}
