// api/push.js — web push for CampusNav (home-screen app on iPhone/Android, browsers).
//   GET                         → { publicKey }  (the app needs it to subscribe)
//   POST {action:"subscribe", subscription}   → saves this device for the signed-in user
//   POST {action:"unsubscribe"}               → removes all of the user's devices
//   POST {action:"send", toUid, title, body, kind}
//        → notifies a FRIEND; badge = people with unread messages + friend requests
//   POST {action:"broadcast", title, body, url}  (admins only) → notifies everyone
// Subscriptions live at webPush/{uid}. The database rules give apps no access
// to that path, so only this server (admin) can read or write it.
const crypto = require("crypto");
let webpush, adminApp, adminAuth, adminDb;

function admin() {
  if (!webpush) {
    const wp = require("web-push");
    const app = require("firebase-admin/app");
    const auth = require("firebase-admin/auth");
    const db = require("firebase-admin/database");
    webpush = wp; adminApp = app; adminAuth = auth; adminDb = db;
  }
  if (!adminApp.getApps().length) {
    let account;
    try {
      account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || "");
    } catch {
      throw new Error("FIREBASE_SERVICE_ACCOUNT in Vercel is missing or not valid JSON.");
    }
    adminApp.initializeApp({
      credential: adminApp.cert(account),
      databaseURL: process.env.FIREBASE_DATABASE_URL,
    });
  }
  return { auth: adminAuth.getAuth(), db: adminDb.getDatabase() };
}

module.exports = async (req, res) => {
  try {
    const pub = process.env.VAPID_PUBLIC_KEY;
    const priv = process.env.VAPID_PRIVATE_KEY;
    if (req.method === "GET") {
      if (!pub) return res.status(500).json({ error: "VAPID_PUBLIC_KEY is missing in Vercel." });
      return res.status(200).json({ publicKey: pub });
    }
    if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
    if (!pub || !priv) return res.status(500).json({ error: "VAPID keys are missing in Vercel." });

    const { auth, db } = admin();
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:support@campusnav.com.ng", pub, priv);

    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!token) return res.status(401).json({ error: "Not signed in" });
    const { uid } = await auth.verifyIdToken(token);

    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const action = String(body.action || "");

    if (action === "subscribe") {
      const s = body.subscription || {};
      const ok = typeof s.endpoint === "string" && /^https:\/\//.test(s.endpoint) && s.keys && s.keys.p256dh && s.keys.auth;
      if (!ok) return res.status(400).json({ error: "Bad subscription" });
      const key = crypto.createHash("sha1").update(s.endpoint).digest("hex");
      await db.ref(`webPush/${uid}/${key}`).set({
        endpoint: s.endpoint,
        keys: { p256dh: String(s.keys.p256dh), auth: String(s.keys.auth) },
        at: Date.now(),
      });
      return res.status(200).json({ ok: true });
    }

    if (action === "unsubscribe") {
      await db.ref(`webPush/${uid}`).remove();
      return res.status(200).json({ ok: true });
    }

    // Admin only: tell everyone (e.g. a new event). Skips people who turned
    // notifications off, and the admin who sent it.
    if (action === "broadcast") {
      const role = (await db.ref(`users/${uid}/role`).get()).val();
      // Ambassadors with the Events permission may notify their own school only.
      let ambassadorUni = null;
      if (role !== "admin") {
        const ca = (await db.ref(`campusAdmins/${uid}`).get()).val();
        if (!ca || !ca.permissions || ca.permissions.events !== true) {
          return res.status(403).json({ error: "Admins only." });
        }
        ambassadorUni = String(ca.universityId || "");
        if (!ambassadorUni) return res.status(403).json({ error: "Admins only." });
      }
      const all = (await db.ref("webPush").get()).val() || {};
      // Optional: only students of one university (no universityId = UNILAG).
      const onlyUni =
        ambassadorUni ||
        (/^[a-z]{2,12}$/.test(String(body.universityId || ""))
          ? String(body.universityId)
          : null);
      const payload = JSON.stringify({
        title: String(body.title || "CampusNav").slice(0, 80),
        body: String(body.body || "").slice(0, 160),
        url: /^\/[A-Za-z0-9/_-]*$/.test(String(body.url || "")) ? String(body.url) : "/home",
        tag: `broadcast-${Date.now()}`,
      });
      let sent = 0;
      await Promise.all(
        Object.entries(all).map(async ([toUid, subs]) => {
          if (toUid === uid) return;
          const pref = (await db.ref(`users/${toUid}/settings/notificationsEnabled`).get()).val();
          if (pref === false) return;
          if (onlyUni) {
            const theirs = (await db.ref(`users/${toUid}/universityId`).get()).val() || "unilag";
            if (theirs !== onlyUni) return;
          }
          await Promise.all(
            Object.entries(subs || {}).map(async ([key, s]) => {
              try {
                await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, { TTL: 86400 });
                sent++;
              } catch (e) {
                if (e && (e.statusCode === 404 || e.statusCode === 410)) await db.ref(`webPush/${toUid}/${key}`).remove();
              }
            }),
          );
        }),
      );
      return res.status(200).json({ sent });
    }

    if (action === "send") {
      const toUid = String(body.toUid || "");
      if (!toUid || toUid === uid) return res.status(400).json({ error: "Bad recipient" });
      const friendStatus = (await db.ref(`friends/${toUid}/${uid}/status`).get()).val();
      if (friendStatus !== "accepted") return res.status(403).json({ error: "Not friends" });

      const [subsSnap, prefSnap, unreadSnap, reqSnap, blockSnap] = await Promise.all([
        db.ref(`webPush/${toUid}`).get(),
        db.ref(`users/${toUid}/settings/notificationsEnabled`).get(),
        db.ref(`unread/${toUid}`).get(),
        db.ref(`friendRequests/${toUid}`).get(),
        db.ref(`blocks/${toUid}/${uid}`).get(),
      ]);
      if (prefSnap.val() === false || blockSnap.exists()) return res.status(200).json({ sent: 0 });
      const subs = subsSnap.val() || {};
      if (!Object.keys(subs).length) return res.status(200).json({ sent: 0 });

      // Badge: one per PERSON with unread messages (+ pending friend requests).
      const people = new Set(
        Object.entries(unreadSnap.val() || {})
          .filter(([, n]) => typeof n === "number" && n > 0)
          .map(([k]) => k),
      );
      if (body.kind !== "friend") people.add(uid); // this message may not be counted yet
      const badge = people.size + Object.keys(reqSnap.val() || {}).length;

      const payload = JSON.stringify({
        title: String(body.title || "CampusNav").slice(0, 80),
        body: String(body.body || "").slice(0, 160),
        url: "/home",
        tag: `chat-${uid}`,
        badge,
      });
      let sent = 0;
      await Promise.all(
        Object.entries(subs).map(async ([key, s]) => {
          try {
            await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, { TTL: 86400, urgency: "high" });
            sent++;
          } catch (e) {
            // The phone unsubscribed or the app was deleted: forget this device.
            if (e && (e.statusCode === 404 || e.statusCode === 410)) await db.ref(`webPush/${toUid}/${key}`).remove();
          }
        }),
      );
      return res.status(200).json({ sent, badge });
    }

    return res.status(400).json({ error: "Unknown action" });
  } catch (e) {
    return res.status(500).json({ error: e.message || "Push failed" });
  }
};