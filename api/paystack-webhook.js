// api/paystack-webhook.js — Paystack calls this after every payment, even if
// the payer closed the page early. We never trust the message itself: we ask
// Paystack directly (verifyAndActivate) before activating anything.
const { verifyAndActivate } = require("./_paystack");

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(200).json({ ok: true });
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const reference = body?.data?.reference;
    if (body?.event === "charge.success" && reference && /^[A-Za-z0-9_-]{6,100}$/.test(reference)) {
      await verifyAndActivate(reference);
    }
  } catch (e) {
    console.error("paystack webhook failed", e);
  }
  // Always answer 200 so Paystack doesn't keep retrying our own errors.
  return res.status(200).json({ received: true });
};