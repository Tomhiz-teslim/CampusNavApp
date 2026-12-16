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

    // Is "free listings" switched on? (Anyone may ask; the app uses it to
    // show "Publish free" instead of "Pay ₦1,000".)
    if (body.action === "config") {
      const { auth, db } = admin();
      const free = (await db.ref("appSettings/freeListings").get()).val() === true;
      // If signed in, also say whether this account already used its free listing.
      let used = false;
      const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
      if (token) {
        try {
          const { uid } = await auth.verifyIdToken(token);
          used = (await db.ref(`freeListingGrants/${uid}`).get()).exists();
        } catch {}
      }
      return res.status(200).json({ freeListings: free, canUseFree: free && !used });
    }

    // Admin only: switch free listings on or off.
    if (body.action === "setFree") {
      const { auth, db } = admin();
      const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
      if (!token) return res.status(401).json({ error: "Please sign in again." });
      const { uid } = await auth.verifyIdToken(token);
      const role = (await db.ref(`users/${uid}/role`).get()).val();
      if (role !== "admin") return res.status(403).json({ error: "Admins only." });
      const enabled = body.enabled === true;
      await db.ref("appSettings/freeListings").set(enabled);
      await db.ref("appSettings/freeListingsChanged").set({ by: uid, at: Date.now(), enabled });
      return res.status(200).json({ freeListings: enabled });
    }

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

      // Free listings switched on by an admin: publish for 2 months without
      // paying. Once per account; after that they pay as normal.
      const freeOn = (await db.ref("appSettings/freeListings").get()).val() === true;
      if (freeOn) {
        const now = Date.now();
        const claim = await db
          .ref(`freeListingGrants/${uid}`)
          .transaction((cur) => (cur ? undefined : { serviceId, at: now }));
        if (claim.committed) {
          const FREE_MS = 60 * 24 * 60 * 60 * 1000; // 2 months
          const expiresAt = Math.max(now, svc.expiresAt || 0) + FREE_MS;
          await db.ref(`services/${serviceId}`).update({ active: true, isTrial: false, expiresAt });
          await db.ref(`subscriptions/${uid}`).set({
            serviceId, status: "active", paidAt: now, expiresAt,
            amount: 0, method: "free", firstPaymentBonus: false,
          });
          await db.ref(`paymentRequests/${serviceId}`).set({
            serviceId, userId: uid, reference: `FREE-${serviceId}`,
            amount: 0, amountPaid: 0, senderName: "Free listing",
            senderBank: "Free (admin offer)", note: "Free listing — 2 months",
            status: "approved", method: "free", createdAt: now, approvedAt: now,
          });
          await db.ref(`paymentHistory/${serviceId}`).push({
            event: "free_listing", userId: uid, amount: 0, expiresAt, at: now,
          });
          return res.status(200).json({ free: true, expiresAt });
        }
        // This account already used its free listing: pay as normal below.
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