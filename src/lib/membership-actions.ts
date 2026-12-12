"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "./db";
import { getClubOr404, requireMember } from "./data";
import { addCharge, getAccount } from "./ledger";
import { convenienceFee, formatMoney, rupeesToPaise } from "./billing";
import { checkDocument, namesMatch, nextStatus, normalizeMembership, sniffType } from "./membership";
import { applicationByToken, applyCategories, getApplication, membershipSettings } from "./membership-data";
import { notify, type Outgoing } from "./notify";
import { createOrder, razorpayEnabled, verifySignature } from "./razorpay";
import { clubNow } from "./time";
import { siteUrl } from "./url";
import { cleanPhone, type FormState } from "./actions";

function newToken() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Public apply page: no sign-in. */
export async function submitApplication(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const club = await getClubOr404(slug);
  const settings = await membershipSettings(club.id);
  if (!settings.open) return { error: "The club is not taking applications right now." };
  if (String(form.get("website") ?? "")) return { error: "Please try again." }; // filled in only by spam robots
  const str = (k: string) => String(form.get(k) ?? "").trim();
  const name = str("name").replace(/\s+/g, " ");
  const phone = await cleanPhone(str("phone"));
  const email = str("email") || null;
  const dob = str("dob") || null;
  const category = str("category");
  if (name.length < 3) return { error: "Enter your full name." };
  if (phone.length !== 10) return { error: "Enter your 10 digit mobile number." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Check your email address." };
  if (dob && !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return { error: "Check your date of birth." };
  if (!str("address")) return { error: "Enter your address." };
  if (!(await applyCategories(club)).includes(category)) return { error: "Choose the membership you are applying for." };

  const [existing] = await db()`select 1 from members where club_id = ${club.id} and phone = ${phone} and active`;
  if (existing) return { error: "This mobile number already belongs to a member. Please sign in instead." };
  const [open] = await db()`select 1 from membership_applications where club_id = ${club.id} and phone = ${phone} and status in ('sponsors', 'committee')`;
  if (open) return { error: "There is already an application for this mobile number. Use the link we sent you to see how it is going." };

  const sponsor = async (who: string) => {
    const typed = str(`${who}Name`);
    const mobile = await cleanPhone(str(`${who}Phone`));
    if (!typed || mobile.length !== 10) return { error: `Enter your ${who}'s name and mobile number.` };
    const [m] = await db()`select id, name from members where club_id = ${club.id} and phone = ${mobile} and active and (role = 'member' or lower(category) <> 'staff')`;
    if (!m || !namesMatch(typed, m.name))
      return { error: `We couldn't find a member called ${typed} with mobile ${mobile}. Please check with your ${who}.` };
    return { id: m.id as string, name: m.name as string };
  };
  const proposer = await sponsor("proposer");
  if ("error" in proposer) return proposer;
  const seconder = await sponsor("seconder");
  if ("error" in seconder) return seconder;
  if (proposer.id === seconder.id) return { error: "Your proposer and seconder must be two different members." };

  const docs: { label: string; file: File; bytes: Uint8Array }[] = [];
  for (const [i, label] of settings.requiredDocs.entries()) {
    const f = form.get(`doc${i}`);
    const file = f instanceof File ? f : null;
    if (!file || !file.size) return { error: `Please upload: ${label}.` };
    if (file.size > 2 * 1024 * 1024) return { error: `${label} is too big. Each file can be up to 2 MB.` };
    const bytes = new Uint8Array(await file.arrayBuffer());
    const err = checkDocument(label, file.size, bytes);
    if (err) return { error: err };
    docs.push({ label, file, bytes });
  }

  const token = newToken();
  await db().begin(async (tx) => {
    const [a] = await tx`
      insert into membership_applications (club_id, token, name, phone, email, address, date_of_birth, occupation, category, proposer_id, seconder_id)
      values (${club.id}, ${token}, ${name}, ${phone}, ${email}, ${str("address")}, ${dob}, ${str("occupation") || null}, ${category},
              ${proposer.id}, ${seconder.id})
      returning id`;
    for (const d of docs)
      await tx`insert into application_documents (club_id, application_id, doc_name, filename, mime, size, data)
        values (${club.id}, ${a.id}, ${d.label}, ${d.file.name.slice(0, 120) || "document"}, ${sniffType(d.bytes)}, ${d.bytes.length}, ${Buffer.from(d.bytes)})`;
    const base = await siteUrl();
    await notify(
      [
        {
          clubId: club.id,
          phone,
          kind: "application_received",
          body: `${club.name}: thank you, ${name}. We have your membership application. Your proposer and seconder will now be asked to sign it. Follow it here: ${base}/${slug}/apply/${token}`,
        },
        ...[
          { m: proposer, role: "proposer" },
          { m: seconder, role: "seconder" },
        ].map(({ m, role }) => ({
          clubId: club.id,
          memberId: m.id,
          kind: "application_sponsor",
          body: `${club.name}: ${name} has applied for ${category} membership and named you as ${role}. Please approve or decline in the app: ${base}/${slug}/sponsor`,
        })),
      ],
      tx,
    );
  });
  redirect(`/${slug}/apply/${token}?new=1`);
}

/** Proposer or seconder signs off (or declines) from their account. */
export async function sponsorDecision(slug: string, appId: string, approve: boolean): Promise<FormState> {
  const { club, member } = await requireMember(slug);
  const a = await getApplication(club.id, appId);
  if (!a || a.status !== "sponsors") return { error: "This application is not waiting for you." };
  const asProposer = a.proposer_id === member.id && a.proposer_status === "pending";
  const asSeconder = a.seconder_id === member.id && a.seconder_status === "pending";
  if (!asProposer && !asSeconder) return { error: "This application is not waiting for you." };
  const decision = approve ? "approved" : "declined";
  const p = asProposer ? decision : a.proposer_status;
  const s = asSeconder ? decision : a.seconder_status;
  const status = nextStatus(p, s);
  await db()`
    update membership_applications set
      proposer_status = ${p}, seconder_status = ${s}, status = ${status},
      proposer_at = case when ${asProposer} then now() else proposer_at end,
      seconder_at = case when ${asSeconder} then now() else seconder_at end
    where id = ${a.id}`;
  const role = asProposer ? "proposer" : "seconder";
  const link = `${await siteUrl()}/${slug}/apply/${a.token}`;
  const msgs: Outgoing[] = [
    {
      clubId: club.id,
      phone: a.phone,
      kind: "application_update",
      body:
        status === "declined"
          ? `${club.name}: your ${role} has not signed your membership application, so it cannot go ahead. Please contact the club office.`
          : `${club.name}: your ${role} ${member.name} has signed your membership application.${status === "committee" ? " It now goes to the committee." : ""} ${link}`,
    },
  ];
  if (status === "committee") {
    const admins = await db()`select id from members where club_id = ${club.id} and role = 'admin' and active`;
    const adminLink = `${await siteUrl()}/${slug}/admin/applications/${a.id}`;
    for (const x of admins)
      msgs.push({
        clubId: club.id,
        memberId: x.id,
        kind: "application_committee",
        body: `${club.name}: ${a.name}'s membership application (${a.category}) is signed by both sponsors and ready for the committee. ${adminLink}`,
      });
  }
  await notify(msgs);
  revalidatePath(`/${slug}`, "layout");
  return { ok: approve ? "Thank you, you have signed this application." : "You have declined this application." };
}

/** The committee (secretary) approves or declines. Approval makes the member and invoices the joining fee. */
export async function committeeDecision(slug: string, appId: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member, now } = await requireMember(slug, ["admin"]);
  const approve = form.get("decision") === "approve";
  const a = await getApplication(club.id, appId);
  if (!a || (a.status !== "committee" && a.status !== "sponsors")) return { error: "This application has already been decided." };
  if (approve && a.status !== "committee") return { error: "Both the proposer and the seconder must sign first." };
  const note = String(form.get("note") ?? "").trim() || null;
  const link = `${await siteUrl()}/${slug}/apply/${a.token}`;
  if (!approve) {
    await db()`update membership_applications set status = 'declined', decision_note = ${note}, decided_by = ${member.id}, decided_at = now() where id = ${a.id}`;
    await notify({
      clubId: club.id,
      phone: a.phone,
      kind: "application_declined",
      body: `${club.name}: we are sorry, the committee has not approved your membership application.${note ? ` ${note}` : ""} Please contact the club office with any questions.`,
    });
    revalidatePath(`/${slug}/admin/applications`, "layout");
    return { ok: "Application declined. The applicant has been told." };
  }
  const fee = club.billing.fees[a.category]?.joining ?? 0;
  let total = 0;
  try {
    total = await db().begin(async (tx) => {
      const [taken] = await tx`select id, active from members where club_id = ${club.id} and phone = ${a.phone}`;
      if (taken?.active) throw new Error("TAKEN");
      const [m] = taken
        ? await tx`update members set name = ${a.name}, category = ${a.category}, role = 'member', active = true, family_of = null,
                     email = ${a.email}, joined_on = ${now.date} where id = ${taken.id} returning id`
        : await tx`insert into members (club_id, name, phone, category, role, email, joined_on)
                   values (${club.id}, ${a.name}, ${a.phone}, ${a.category}, 'member', ${a.email}, ${now.date}) returning id`;
      let chargeId: string | null = null;
      if (fee > 0)
        chargeId = await addCharge(tx, club, now.date, {
          accountId: m.id,
          memberId: m.id,
          kind: "joining",
          description: `Joining fee (${a.category})`,
          amount: rupeesToPaise(fee),
          createdBy: member.id,
        });
      await tx`update membership_applications set status = 'approved', decision_note = ${note}, decided_by = ${member.id}, decided_at = now(),
                 member_id = ${m.id}, joining_charge_id = ${chargeId} where id = ${a.id}`;
      if (!chargeId) return 0;
      const [c] = await tx`select total from charges where id = ${chargeId}`;
      return c.total as number;
    });
  } catch (e) {
    if ((e as Error).message === "TAKEN") return { error: "This mobile number is already on the member list." };
    throw e;
  }
  await notify({
    clubId: club.id,
    phone: a.phone,
    kind: "application_approved",
    body:
      `${club.name}: welcome! The committee has approved your ${a.category} membership.` +
      (total ? ` Your joining fee of ${formatMoney(total)} (with GST) is due: ${razorpayEnabled() ? `pay online at ${link} or ` : ""}pay at the club office.` : "") +
      ` Sign in to book tee times with your mobile number: ${await siteUrl()}/${slug}/login`,
  });
  revalidatePath(`/${slug}`, "layout");
  return { ok: `Approved. ${a.name} is now a member${total ? ` and the joining fee of ${formatMoney(total)} is invoiced` : ""}.` };
}

export async function saveMembershipSettings(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requireMember(slug, ["admin"]);
  const docs = String(form.get("requiredDocs") ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 8);
  const s = normalizeMembership({ open: form.get("open") === "on", requiredDocs: docs, intro: String(form.get("intro") ?? "").trim() });
  await db()`update clubs set membership = ${db().json(s as never)} where id = ${club.id}`;
  revalidatePath(`/${slug}`, "layout");
  return { ok: "Saved." };
}

// ---------- applicant pays the joining fee online (only when Razorpay is set up) ----------

async function applicantAccount(slug: string, token: string) {
  const club = await getClubOr404(slug);
  const a = await applicationByToken(club.id, token);
  if (!a || a.status !== "approved" || !a.member_id) return null;
  const { status } = await getAccount(club, a.member_id, clubNow(club.timezone).date);
  return { club, a, memberId: a.member_id, due: Math.max(0, status.balance) };
}

export async function startApplicantPayment(slug: string, token: string) {
  if (!razorpayEnabled()) return { error: "Online payment is not set up yet. Please pay at the club office." };
  const x = await applicantAccount(slug, token);
  if (!x || x.due <= 0) return { error: "Nothing to pay." };
  const fee = convenienceFee(x.due, x.club.billing);
  const order = await createOrder(x.due + fee, `${x.club.slug}-join-${Date.now()}`, { club: x.club.slug, account: x.memberId });
  await db()`insert into payments (club_id, account_id, amount, fee, method, status, gateway_order_id)
    values (${x.club.id}, ${x.memberId}, ${x.due}, ${fee}, 'online', 'pending', ${order.id})`;
  return {
    order: { orderId: order.id, keyId: process.env.RAZORPAY_KEY_ID!, amount: x.due, fee, name: x.a.name, phone: x.a.phone, club: x.club.name },
  };
}

export async function confirmApplicantPayment(
  slug: string,
  token: string,
  r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string },
): Promise<FormState> {
  const x = await applicantAccount(slug, token);
  if (!x) return { error: "Application not found." };
  if (!(await verifySignature(r.razorpay_order_id, r.razorpay_payment_id, r.razorpay_signature)))
    return { error: "We could not confirm this payment. If money was taken, please contact the club office." };
  const [p] = await db()`update payments set status = 'paid', reference = ${r.razorpay_payment_id}
    where gateway_order_id = ${r.razorpay_order_id} and club_id = ${x.club.id} and account_id = ${x.memberId} returning amount`;
  if (!p) return { error: "Payment not found. Please contact the club office." };
  await notify({ clubId: x.club.id, memberId: x.memberId, kind: "payment_received", body: `${x.club.name}: we have received ${formatMoney(p.amount)}. Thank you and welcome to the club!` });
  revalidatePath(`/${slug}/apply/${token}`);
  return { ok: "Payment received. Thank you and welcome to the club!" };
}
