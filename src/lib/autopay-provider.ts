import "server-only";
import { razorpayEnabled } from "./razorpay";

// UPI Autopay provider. Everything that talks to the payment gateway is in this one file.
// Today it runs in TEST MODE only: mandates are approved by a button in the app and debits are
// simulated (nobody is ever charged). To go live with Razorpay, fill in the three TODOs below and
// set AUTOPAY_MODE=live (with RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET).

export type Mode = "test" | "live";

export function autopayMode(): Mode {
  return process.env.AUTOPAY_MODE === "live" && razorpayEnabled() ? "live" : "test";
}

export type MandateRequest = { mandateId: string; accountId: string; name: string; phone: string; maxAmount: number; upiId: string | null };

/**
 * Start a mandate. In test mode nothing is sent anywhere: the member approves it with a test button.
 * Returns a gateway reference and, when live, the URL or intent the member opens to approve in their UPI app.
 */
export async function createMandate(r: MandateRequest): Promise<{ gatewayRef: string; approveUrl: string | null }> {
  if (autopayMode() === "test") return { gatewayRef: `TEST-MANDATE-${r.mandateId.slice(0, 8).toUpperCase()}`, approveUrl: null };
  // TODO(razorpay live): create a customer (POST /v1/customers), then a UPI recurring "emandate" registration:
  //   POST /v1/subscription_registration/auth_links with type "upi", method "upi", max_amount r.maxAmount,
  //   frequency "as_presented", expire_at ~10 years. Return the link's short_url as approveUrl and its id as gatewayRef.
  //   Mark the mandate active from the "token.confirmed" webhook (add a route that verifies the webhook signature).
  throw new Error("Live UPI Autopay is not set up yet.");
}

export async function cancelMandate(gatewayRef: string | null): Promise<void> {
  if (autopayMode() === "test" || !gatewayRef) return;
  // TODO(razorpay live): DELETE /v1/customers/:customer_id/tokens/:token_id to cancel the UPI mandate.
  throw new Error("Live UPI Autopay is not set up yet.");
}

export type DebitRequest = { mandateId: string; gatewayRef: string | null; amount: number; description: string; attemptKey: string };

/** Collect one payment on an active mandate. Test mode always succeeds without moving money. */
export async function debit(r: DebitRequest): Promise<{ ok: boolean; reference: string; note?: string }> {
  if (autopayMode() === "test")
    return { ok: true, reference: `AUTOPAY-TEST-${r.attemptKey.replace(/[^A-Za-z0-9]/g, "").slice(-12).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`, note: "Test mode: no money moved" };
  // TODO(razorpay live): create an order (POST /v1/orders, amount r.amount) and a recurring payment on the token:
  //   POST /v1/payments/create/recurring with order_id, customer_id, token (r.gatewayRef), recurring "1".
  //   UPI debits need a pre-debit notice 24 hours before; Razorpay sends it when the order is created.
  //   Return ok=false with the error description if the payment fails, so the attempt is recorded as failed.
  throw new Error("Live UPI Autopay is not set up yet.");
}
