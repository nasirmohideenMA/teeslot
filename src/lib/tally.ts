// Tally export: invoices, credit notes and payments as Tally XML vouchers (or CSV). Pure functions only.
// Amounts in Tally XML: debits are negative with ISDEEMEDPOSITIVE "Yes", credits positive with "No".

export type AccountsSettings = {
  companyName: string; // Tally company to import into (blank = the company open in Tally)
  partyMode: "member" | "single"; // one ledger per member, or one ledger for all members
  singleParty: string; // ledger name when partyMode is "single"
  partyGroup: string; // group for member ledgers created by the import
  createParties: boolean; // add member ledgers to the import file
  incomeLedgers: Record<string, string>; // charge kind -> income ledger
  defaultIncome: string;
  cgst: string;
  sgst: string;
  cash: string; // cash payments
  bank: string; // UPI, card, cheque and online payments
  salesType: string;
  creditType: string;
  receiptType: string;
};

export const DEFAULT_ACCOUNTS: AccountsSettings = {
  companyName: "",
  partyMode: "member",
  singleParty: "Members",
  partyGroup: "Sundry Debtors",
  createParties: true,
  incomeLedgers: {
    joining: "Entrance Fees",
    dues: "Membership Fees",
    interest: "Interest on Late Payment",
    guest_fee: "Green Fees",
    green_fee: "Green Fees",
  },
  defaultIncome: "Other Income",
  cgst: "Output CGST",
  sgst: "Output SGST",
  cash: "Cash",
  bank: "Bank",
  salesType: "Sales",
  creditType: "Credit Note",
  receiptType: "Receipt",
};

export function normalizeAccounts(raw: unknown): AccountsSettings {
  const a = (raw && typeof raw === "object" ? raw : {}) as Partial<AccountsSettings>;
  // A saved map is used as it is (kinds left out go to the default income ledger); nothing saved yet = the defaults.
  const out = { ...DEFAULT_ACCOUNTS, ...a, incomeLedgers: { ...(a.incomeLedgers ?? DEFAULT_ACCOUNTS.incomeLedgers) } };
  for (const k of ["singleParty", "partyGroup", "defaultIncome", "cgst", "sgst", "cash", "bank", "salesType", "creditType", "receiptType"] as const)
    if (!String(out[k] ?? "").trim()) out[k] = DEFAULT_ACCOUNTS[k];
  return out;
}

/** "dues: Membership Fees" lines -> map. */
export function parseLedgerMap(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const i = line.indexOf(":");
    if (i < 0) continue;
    const k = line.slice(0, i).trim();
    const v = line.slice(i + 1).trim();
    if (k && v) out[k] = v;
  }
  return out;
}

export const ledgerMapToText = (m: Record<string, string>) =>
  Object.entries(m)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");

export type TallyCharge = {
  doc_no: string;
  date: string; // YYYY-MM-DD
  kind: string; // "credit_note" for credit notes
  income_kind: string; // the kind of the charge (for a credit note, the kind of the invoice it reverses)
  member: string;
  phone: string;
  description: string;
  amount: number; // paise before GST (negative for credit notes)
  gst: number; // paise (negative for credit notes)
  total: number;
  against: string | null;
};

export type TallyPayment = { id: string; date: string; member: string; phone: string; amount: number; method: string; reference: string | null };

export const xmlEscape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

const money = (paise: number) => (paise / 100).toFixed(2);
const tallyDate = (d: string) => d.replace(/-/g, "");

export function partyLedger(s: AccountsSettings, member: string, phone: string) {
  return s.partyMode === "single" ? s.singleParty : `${member} (${phone})`;
}

export const incomeLedger = (s: AccountsSettings, kind: string) => s.incomeLedgers[kind] || s.defaultIncome;

/** GST split half and half (supplies within the state). */
export function splitGst(gst: number): { cgst: number; sgst: number } {
  const cgst = Math.round(gst / 2);
  return { cgst, sgst: gst - cgst };
}

type Entry = { ledger: string; debit: boolean; amount: number }; // amount in paise, positive

function entryXml(e: Entry) {
  return [
    "<ALLLEDGERENTRIES.LIST>",
    `<LEDGERNAME>${xmlEscape(e.ledger)}</LEDGERNAME>`,
    `<ISDEEMEDPOSITIVE>${e.debit ? "Yes" : "No"}</ISDEEMEDPOSITIVE>`,
    `<AMOUNT>${e.debit ? "-" : ""}${money(e.amount)}</AMOUNT>`,
    "</ALLLEDGERENTRIES.LIST>",
  ].join("");
}

function voucherXml(type: string, date: string, number: string, party: string, narration: string, entries: Entry[]) {
  return [
    "<TALLYMESSAGE xmlns:UDF=\"TallyUDF\">",
    `<VOUCHER VCHTYPE="${xmlEscape(type)}" ACTION="Create" OBJVIEW="Accounting Voucher View">`,
    `<DATE>${tallyDate(date)}</DATE>`,
    `<EFFECTIVEDATE>${tallyDate(date)}</EFFECTIVEDATE>`,
    `<VOUCHERTYPENAME>${xmlEscape(type)}</VOUCHERTYPENAME>`,
    `<VOUCHERNUMBER>${xmlEscape(number)}</VOUCHERNUMBER>`,
    `<REFERENCE>${xmlEscape(number)}</REFERENCE>`,
    `<PARTYLEDGERNAME>${xmlEscape(party)}</PARTYLEDGERNAME>`,
    `<NARRATION>${xmlEscape(narration)}</NARRATION>`,
    "<PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>",
    ...entries.filter((e) => e.amount !== 0).map(entryXml),
    "</VOUCHER>",
    "</TALLYMESSAGE>",
  ].join("\n");
}

/** Ledger entries of an invoice (Sales) or credit note (Credit Note). Debits equal credits. */
export function chargeEntries(s: AccountsSettings, c: TallyCharge): Entry[] {
  const party = partyLedger(s, c.member, c.phone);
  const { cgst, sgst } = splitGst(Math.abs(c.gst));
  const isCredit = c.kind === "credit_note" || c.total < 0;
  // Invoice: member debited with the total; income and taxes credited. A credit note is the reverse.
  return [
    { ledger: party, debit: !isCredit, amount: Math.abs(c.total) },
    { ledger: incomeLedger(s, c.income_kind), debit: isCredit, amount: Math.abs(c.amount) },
    { ledger: s.cgst, debit: isCredit, amount: cgst },
    { ledger: s.sgst, debit: isCredit, amount: sgst },
  ];
}

export function paymentEntries(s: AccountsSettings, p: TallyPayment): Entry[] {
  return [
    { ledger: p.method === "cash" ? s.cash : s.bank, debit: true, amount: p.amount },
    { ledger: partyLedger(s, p.member, p.phone), debit: false, amount: p.amount },
  ];
}

const METHOD = { cash: "Cash", cheque: "Cheque", upi: "UPI", card: "Card", online: "Online" } as Record<string, string>;

export function buildTallyXml(s: AccountsSettings, charges: TallyCharge[], payments: TallyPayment[]): string {
  const msgs: string[] = [];
  if (s.createParties && s.partyMode === "member") {
    const parties = new Set([...charges, ...payments].map((x) => partyLedger(s, x.member, x.phone)));
    for (const p of [...parties].sort())
      msgs.push(
        [
          "<TALLYMESSAGE xmlns:UDF=\"TallyUDF\">",
          `<LEDGER NAME="${xmlEscape(p)}" ACTION="Create">`,
          `<NAME.LIST><NAME>${xmlEscape(p)}</NAME></NAME.LIST>`,
          `<PARENT>${xmlEscape(s.partyGroup)}</PARENT>`,
          "<ISBILLWISEON>No</ISBILLWISEON>",
          "</LEDGER>",
          "</TALLYMESSAGE>",
        ].join("\n"),
      );
  }
  for (const c of charges) {
    const isCredit = c.kind === "credit_note" || c.total < 0;
    msgs.push(
      voucherXml(
        isCredit ? s.creditType : s.salesType,
        c.date,
        c.doc_no,
        partyLedger(s, c.member, c.phone),
        c.description + (c.against ? ` (against ${c.against})` : ""),
        chargeEntries(s, c),
      ),
    );
  }
  for (const p of payments)
    msgs.push(
      voucherXml(
        s.receiptType,
        p.date,
        `RCPT-${p.id.slice(0, 8).toUpperCase()}`,
        partyLedger(s, p.member, p.phone),
        `${METHOD[p.method] ?? p.method} payment${p.reference ? ` ref ${p.reference}` : ""}`,
        paymentEntries(s, p),
      ),
    );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<ENVELOPE>",
    "<HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>",
    "<BODY>",
    "<IMPORTDATA>",
    "<REQUESTDESC>",
    "<REPORTNAME>Vouchers</REPORTNAME>",
    s.companyName ? `<STATICVARIABLES><SVCURRENTCOMPANY>${xmlEscape(s.companyName)}</SVCURRENTCOMPANY></STATICVARIABLES>` : "",
    "</REQUESTDESC>",
    "<REQUESTDATA>",
    ...msgs,
    "</REQUESTDATA>",
    "</IMPORTDATA>",
    "</BODY>",
    "</ENVELOPE>",
    "",
  ]
    .filter((l) => l !== "")
    .join("\n");
}

/** One line per ledger entry: Date, Voucher type, Number, Ledger, Debit, Credit, Narration. */
export function buildTallyCsv(s: AccountsSettings, charges: TallyCharge[], payments: TallyPayment[]): string {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows: unknown[][] = [["Date", "Voucher type", "Voucher number", "Ledger", "Debit", "Credit", "Narration"]];
  const add = (date: string, type: string, no: string, narration: string, entries: Entry[]) => {
    for (const e of entries.filter((x) => x.amount !== 0))
      rows.push([date, type, no, e.ledger, e.debit ? money(e.amount) : "", e.debit ? "" : money(e.amount), narration]);
  };
  for (const c of charges) {
    const isCredit = c.kind === "credit_note" || c.total < 0;
    add(c.date, isCredit ? s.creditType : s.salesType, c.doc_no, c.description, chargeEntries(s, c));
  }
  for (const p of payments)
    add(p.date, s.receiptType, `RCPT-${p.id.slice(0, 8).toUpperCase()}`, `${METHOD[p.method] ?? p.method} payment`, paymentEntries(s, p));
  return "﻿" + rows.map((r) => r.map(esc).join(",")).join("\r\n");
}
