// api/pay.js — Paystack payments for the ₦1,000 listing subscription.
//
//   POST { action: "start",  serviceId }  (signed in) → { url, reference }
//        Opens Paystack checkout for the owner's listing. The price is set
//        here on the server, never by the app.
//   POST { action: "verify", reference }              → { status, expiresAt }
//        Asks Paystack if it was paid and, if so, activates the listing.
//   GET  (in a browser)                               → quick self-check
module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();

  try {
    // Loaded here so any problem is shown as a readable message.
    const { SITE, SUBSCRIPTION_FEE, admin, paystack, verifyAndActivate } = require("./_paystack");
    if (req.method !== "POST") {
      admin();
      if (!process.env.PAYSTACK_SECRET_KEY) throw new Error("PAYSTACK_SECRET_KEY is missing in Vercel.");
      const mode = process.env.PAYSTACK_SECRET_KEY.startsWith("sk_live_") ? "LIVE" : "TEST";
      return res.status(200).json({ ok: true, info: `Payments are set up (${mode} mode).` });
    }

    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};

    if (body.action === "verify") {
      const reference = String(body.reference || "").trim();
      if (!/^[A-Za-z0-9_-]{6,100}$/.test(reference)) {
        return res.status(400).json({ error: "Invalid payment reference" });
      }
      const result = await verifyAndActivate(reference);
      return res.status(200).json(result);
    }

    if (body.action === "start") {
      const { auth, db } = admin();
      const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
      if (!token) return res.status(401).json({ error: "Please sign in again." });
      const { uid, email: tokenEmail } = await auth.verifyIdToken(token);

      const serviceId = String(body.serviceId || "");
      if (!/^[A-Za-z0-9_-]{1,100}$/.test(serviceId)) {
        return res.status(400).json({ error: "Invalid listing" });
      }
      const svc = (await db.ref(`services/${serviceId}`).get()).val();
      if (!svc || svc.userId !== uid) {
        return res.status(403).json({ error: "You can only pay for your own listing." });
      }
      const email =
        tokenEmail || (await db.ref(`users/${uid}/email`).get()).val() || "";
      if (!email) return res.status(400).json({ error: "Your account has no email address." });

      // Paystack references may only use letters, numbers and "-".
      const reference = `CN-${serviceId}-${Date.now()}`.replace(/[^A-Za-z0-9-]/g, "");
      const tx = await paystack("/transaction/initialize", {
        method: "POST",
        body: JSON.stringify({
          email,
          amount: SUBSCRIPTION_FEE * 100, // kobo
          currency: "NGN",
          reference,
          callback_url: `${SITE}/payment-complete`,
          metadata: {
            uid,
            serviceId,
            custom_fields: [
              { display_name: "Listing", variable_name: "listing", value: String(svc.name || serviceId) },
            ],
          },
        }),
      });
      await db.ref(`paystackPayments/${reference}`).set({
        uid,
        serviceId,
        amount: SUBSCRIPTION_FEE,
        createdAt: Date.now(),
      });
      return res.status(200).json({ url: tx.authorization_url, reference });
    }

    return res.status(400).json({ error: "Unknown action" });
  } catch (e) {
    console.error("pay failed", e);
    return res.status(500).json({ ok: false, error: String(e?.message || e).slice(0, 300) });
  }
};