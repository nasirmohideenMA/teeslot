"use server";

import { revalidatePath } from "next/cache";
import { db } from "./db";
import { requireMember } from "./data";
import { normalizeAccounts, parseLedgerMap } from "./tally";
import type { FormState } from "./actions";

/** Ledger names used in the Tally export. */
export async function saveAccountsSettings(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requireMember(slug, ["admin"]);
  const str = (k: string) => String(form.get(k) ?? "").trim();
  const s = normalizeAccounts({
    companyName: str("companyName"),
    partyMode: str("partyMode") === "single" ? "single" : "member",
    singleParty: str("singleParty"),
    partyGroup: str("partyGroup"),
    createParties: form.get("createParties") === "on",
    incomeLedgers: parseLedgerMap(str("incomeLedgers")),
    defaultIncome: str("defaultIncome"),
    cgst: str("cgst"),
    sgst: str("sgst"),
    cash: str("cash"),
    bank: str("bank"),
    salesType: str("salesType"),
    creditType: str("creditType"),
    receiptType: str("receiptType"),
  });
  await db()`update clubs set accounts = ${db().json(s as never)} where id = ${club.id}`;
  revalidatePath(`/${slug}/billing/accounts`);
  return { ok: "Ledger names saved." };
}
