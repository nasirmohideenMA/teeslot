"use server";

import { revalidatePath } from "next/cache";
import { db } from "./db";
import { requireMember, requirePermission } from "./data";
import { accountOf } from "./ledger";
import { formatMoney, rupeesToPaise } from "./billing";
import { SCOPE_LABELS, type Scope } from "./autopay";
import { autopayMode, cancelMandate as providerCancel, createMandate } from "./autopay-provider";
import { runAccountsJobs } from "./jobs/accounts";
import { notify } from "./notify";
import type { FormState } from "./actions";

/** The family head sets up a mandate. In test mode it waits for the test approval button. */
export async function setupMandate(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member } = await requireMember(slug);
  const accountId = accountOf(member);
  if (accountId !== member.id) return { error: "UPI Autopay is set up by the member who pays the family's bill." };
  const scope: Scope = form.get("scope") === "dues_and_balance" ? "dues_and_balance" : "dues";
  const max = rupeesToPaise(Number(String(form.get("max") ?? "").replace(/[^\d.]/g, "")));
  const upi = String(form.get("upi") ?? "").trim() || null;
  if (!(max >= 100)) return { error: "Enter the most that can be collected at one time." };
  if (max > rupeesToPaise(100000)) return { error: "UPI Autopay can collect at most ₹1,00,000 at a time." };
  if (upi && !/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(upi)) return { error: "Check your UPI ID, e.g. name@okhdfcbank." };
  const mode = autopayMode();
  try {
    await db().begin(async (tx) => {
      const [m] = await tx`
        insert into autopay_mandates (club_id, account_id, set_up_by, scope, max_amount, upi_id, mode)
        values (${club.id}, ${accountId}, ${member.id}, ${scope}, ${max}, ${upi}, ${mode}) returning id`;
      const r = await createMandate({ mandateId: m.id, accountId, name: member.name, phone: member.phone, maxAmount: max, upiId: upi });
      await tx`update autopay_mandates set gateway_ref = ${r.gatewayRef} where id = ${m.id}`;
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { error: "You already have UPI Autopay set up. Cancel it first to change it." };
    return { error: (e as Error).message };
  }
  revalidatePath(`/${slug}`, "layout");
  return { ok: mode === "test" ? "Set up. Approve it below (test mode)." : "Now approve the mandate in your UPI app." };
}

/** Test mode only: stands in for the member approving the mandate in their UPI app. */
export async function approveTestMandate(slug: string, id: string): Promise<FormState> {
  const { club, member } = await requireMember(slug);
  if (autopayMode() !== "test") return { error: "Approve the mandate in your UPI app." };
  const [m] = await db()`update autopay_mandates set status = 'active', activated_at = now()
    where id = ${id} and club_id = ${club.id} and account_id = ${accountOf(member)} and status = 'pending' and mode = 'test'
    returning scope, max_amount`;
  if (!m) return { error: "Nothing to approve." };
  await notify({
    clubId: club.id,
    memberId: member.id,
    kind: "autopay_active",
    body: `${club.name}: UPI Autopay is on for ${SCOPE_LABELS[m.scope as Scope].toLowerCase()}, up to ${formatMoney(m.max_amount)} at a time. You will get a message before each payment. (Test mode: no money will be taken.)`,
  });
  revalidatePath(`/${slug}`, "layout");
  return { ok: "UPI Autopay is on." };
}

/** The member (or the secretary) cancels a mandate. */
export async function cancelMandate(slug: string, id: string): Promise<FormState> {
  const { club, member } = await requireMember(slug);
  const admin = member.role === "admin";
  const [m] = await db()`select id, account_id, gateway_ref from autopay_mandates where id = ${id} and club_id = ${club.id} and status <> 'cancelled'`;
  if (!m || (!admin && m.account_id !== accountOf(member))) return { error: "Mandate not found." };
  try {
    await providerCancel(m.gateway_ref);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await db()`update autopay_mandates set status = 'cancelled', cancelled_at = now() where id = ${m.id}`;
  await notify({ clubId: club.id, memberId: m.account_id, kind: "autopay_cancelled", body: `${club.name}: your UPI Autopay has been cancelled. Nothing more will be collected.` });
  revalidatePath(`/${slug}`, "layout");
  return { ok: "UPI Autopay cancelled." };
}

/** Secretary pauses or restarts a mandate (e.g. while a bill is disputed). */
export async function pauseMandate(slug: string, id: string, pause: boolean) {
  const { club } = await requireMember(slug, ["admin"]);
  await db()`update autopay_mandates set status = ${pause ? "paused" : "active"}
    where id = ${id} and club_id = ${club.id} and status = ${pause ? "active" : "paused"}`;
  revalidatePath(`/${slug}`, "layout");
}

/** Run today's collections now instead of waiting for the daily job. */
export async function runAutopayNow(slug: string): Promise<FormState> {
  const { club } = await requirePermission(slug, "billing");
  const r = await runAccountsJobs(club.id, new Date().toISOString());
  revalidatePath(`/${slug}`, "layout");
  return {
    ok: r.debits
      ? `Collected ${formatMoney(r.amount)} in ${r.debits} ${r.debits === 1 ? "payment" : "payments"}${autopayMode() === "test" ? " (test mode, no money moved)" : ""}.${r.failed ? ` ${r.failed} failed.` : ""}`
      : r.failed
        ? `${r.failed} payments failed.`
        : "Nothing is due for collection today.",
  };
}
