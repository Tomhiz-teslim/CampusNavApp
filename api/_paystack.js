// api/_paystack.js — shared helpers for the Paystack payment functions.
// Files in api/ that start with "_" are helpers, not web addresses.
//
// Vercel settings used: PAYSTACK_SECRET_KEY, FIREBASE_SERVICE_ACCOUNT,
// FIREBASE_DATABASE_URL, SITE_URL.

// Listing subscription — keep in step with lib/serviceShared.ts.
const SUBSCRIPTION_FEE = 1000; // naira
const SUBSCRIPTION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
// First payment ever from an account: 30 paid days + 30 bonus days.
const FIRST_PAYMENT_BONUS_MS = 30 * 24 * 60 * 60 * 1000;
const SITE = (process.env.SITE_URL || "https://campusnav.com.ng").replace(
  /\/$/,
  "",
);

let adminApp, adminAuth, adminDb;
function admin() {
  if (!(adminApp && adminAuth && adminDb)) {
    const app = require("firebase-admin/app");
    const auth = require("firebase-admin/auth");
    const db = require("firebase-admin/database");
    adminApp = app;
    adminAuth = auth;
    adminDb = db;
  }
  if (!adminApp.getApps().length) {
    let account;
    try {
      account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || "");
    } catch {
      throw new Error(
        "FIREBASE_SERVICE_ACCOUNT in Vercel is missing or not valid JSON.",
      );
    }
    adminApp.initializeApp({
      credential: adminApp.cert(account),
      databaseURL: process.env.FIREBASE_DATABASE_URL,
    });
  }
  return { auth: adminAuth.getAuth(), db: adminDb.getDatabase() };
}

/** Calls the Paystack API with the secret key. */
async function paystack(path, options = {}) {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw new Error("PAYSTACK_SECRET_KEY is missing in Vercel.");
  const res = await fetch(`https://api.paystack.co${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.status === false) {
    throw new Error(data.message || `Paystack error ${res.status}`);
  }
  return data.data;
}

/**
 * Asks Paystack whether `reference` was paid and, if so, activates the
 * listing for 30 days. Safe to call many times: each payment only counts once.
 */
async function verifyAndActivate(reference) {
  const { db } = admin();
  const tx = await paystack(
    `/transaction/verify/${encodeURIComponent(reference)}`,
  );
  let meta = tx.metadata || {};
  if (typeof meta === "string") {
    try {
      meta = JSON.parse(meta);
    } catch {
      meta = {};
    }
  }
  const serviceId = meta.serviceId;
  const uid = meta.uid;

  if (tx.status !== "success") {
    return { status: tx.status || "pending", serviceId };
  }
  if (
    tx.currency !== "NGN" ||
    Number(tx.amount) < SUBSCRIPTION_FEE * 100 ||
    !serviceId ||
    !uid
  ) {
    console.error(
      "Paystack payment did not match",
      reference,
      tx.currency,
      tx.amount,
      meta,
    );
    return { status: "mismatch", serviceId };
  }

  // Count each payment once, even if the app and Paystack both report it.
  const now = Date.now();
  const once = await db
    .ref(`paystackPayments/${reference}/activatedAt`)
    .transaction((cur) => (cur ? undefined : now));
  if (!once.committed) {
    const svc = (await db.ref(`services/${serviceId}`).get()).val() || {};
    return {
      status: "success",
      serviceId,
      expiresAt: svc.expiresAt || null,
      already: true,
    };
  }

  const svcRef = db.ref(`services/${serviceId}`);
  const svc = (await svcRef.get()).val();
  if (!svc || svc.userId !== uid) {
    console.error(
      "Paid for a listing that no longer matches",
      reference,
      serviceId,
      uid,
    );
    return { status: "mismatch", serviceId };
  }
  // First payment ever from this account? (No earlier subscription record.)
  // The bonus is claimed once per account, even if two payments race.
  const hadSubscription = (await db.ref(`subscriptions/${uid}`).get()).exists();
  let bonus = false;
  if (!hadSubscription) {
    const claim = await db
      .ref(`firstPaymentBonus/${uid}`)
      .transaction((cur) => (cur ? undefined : { reference, at: now }));
    bonus = claim.committed;
  }
  const expiresAt =
    Math.max(now, svc.expiresAt || 0) +
    SUBSCRIPTION_DURATION_MS +
    (bonus ? FIRST_PAYMENT_BONUS_MS : 0);
  const paidNaira = Number(tx.amount) / 100;
  const payer =
    [tx.customer?.first_name, tx.customer?.last_name]
      .filter(Boolean)
      .join(" ") ||
    tx.customer?.email ||
    "Online payment";

  await svcRef.update({ active: true, isTrial: false, expiresAt });
  await db.ref(`subscriptions/${uid}`).set({
    serviceId,
    status: "active",
    paidAt: now,
    expiresAt,
    amount: SUBSCRIPTION_FEE,
    reference,
    method: "paystack",
    firstPaymentBonus: bonus,
  });
  // Shows in Admin → Payments → Approved, like a confirmed transfer.
  await db.ref(`paymentRequests/${serviceId}`).set({
    serviceId,
    userId: uid,
    reference,
    amount: SUBSCRIPTION_FEE,
    amountPaid: paidNaira,
    senderName: payer,
    senderBank: `Paystack (${tx.channel || "online"})`,
    note: bonus
      ? "Paid online — first payment: 2 months (1 bonus month)"
      : "Paid online — activated automatically",
    status: "approved",
    method: "paystack",
    createdAt: now,
    approvedAt: now,
  });
  await db.ref(`paymentHistory/${serviceId}`).push({
    event: "paid_online",
    userId: uid,
    reference,
    amount: SUBSCRIPTION_FEE,
    amountPaid: paidNaira,
    expiresAt,
    firstPaymentBonus: bonus,
    at: now,
  });
  await db
    .ref(`paystackPayments/${reference}`)
    .update({ serviceId, uid, amount: paidNaira, expiresAt });
  return { status: "success", serviceId, expiresAt, bonus };
}

module.exports = { SITE, SUBSCRIPTION_FEE, admin, paystack, verifyAndActivate };
