// api/send-email.js — CampusNav email sender (runs on Vercel, free).
//
// The app calls POST /api/send-email with the signed-in admin's Firebase ID
// token. This function:
//   1. checks the token and that the account is an admin (users/{uid}/role),
//   2. collects the email of every user who hasn't switched email updates off
//      (users/{uid}/settings/emailNotifications !== false) and isn't banned,
//   3. sends one email per batch of up to 50 people, everyone in BCC so nobody
//      sees anyone else's address,
//   4. keeps to Gmail's daily limit (emailStats/{YYYY-MM-DD}).
//
// Settings come from Vercel → Settings → Environments → Production:
//   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM,
//   FIREBASE_SERVICE_ACCOUNT, FIREBASE_DATABASE_URL, SITE_URL
//   (optional) EMAIL_DAILY_LIMIT — defaults to 450 (Gmail allows ~500/day).
// Packages are loaded inside the handler, so a loading problem shows up as a
// readable error message instead of Vercel's "This page is unavailable".
let nodemailer, adminApp, adminAuth, adminDb;
function loadPackages() {
  if (nodemailer && adminApp && adminAuth && adminDb) return;
  // Load everything first; only keep it once ALL pieces loaded, so a failure
  // is reported every time instead of being half-remembered.
  const mail = require("nodemailer");
  const app = require("firebase-admin/app");
  const auth = require("firebase-admin/auth");
  const db = require("firebase-admin/database");
  nodemailer = mail;
  adminApp = app;
  adminAuth = auth;
  adminDb = db;
}

const BATCH = 50;
const DAILY_LIMIT = Number(process.env.EMAIL_DAILY_LIMIT || 450);
const SITE = (process.env.SITE_URL || "https://campusnav.com.ng").replace(
  /\/$/,
  "",
);

function admin() {
  loadPackages();
  if (!adminApp.getApps().length) {
    let account;
    try {
      account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || "");
    } catch {
      throw new Error(
        "FIREBASE_SERVICE_ACCOUNT in Vercel is missing or not valid JSON.",
      );
    }
    if (!process.env.FIREBASE_DATABASE_URL) {
      throw new Error("FIREBASE_DATABASE_URL is missing in Vercel.");
    }
    adminApp.initializeApp({
      credential: adminApp.cert(account),
      databaseURL: process.env.FIREBASE_DATABASE_URL,
    });
  }
  return { auth: adminAuth.getAuth(), db: adminDb.getDatabase() };
}

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

function emailHtml({ title, message, buttonText, buttonUrl }) {
  const body = esc(message).replace(/\n/g, "<br>");
  return `<!doctype html><html><body style="margin:0;background:#f5f7f5;font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f7f5;padding:24px 12px;">
   <tr><td align="center">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:18px;overflow:hidden;">
     <tr><td style="background:#1a5c38;padding:22px 24px;color:#ffffff;">
       <div style="font-size:12px;letter-spacing:1px;opacity:.8;font-weight:bold;">CAMPUSNAV</div>
       <div style="font-size:22px;font-weight:bold;margin-top:4px;">${esc(title)}</div>
     </td></tr>
     <tr><td style="padding:24px;color:#374151;font-size:15px;line-height:23px;">
       ${body}
       <div style="margin-top:24px;">
         <a href="${esc(buttonUrl)}" style="display:inline-block;background:#1a5c38;color:#ffffff;text-decoration:none;font-weight:bold;padding:13px 22px;border-radius:12px;">${esc(buttonText)}</a>
       </div>
     </td></tr>
     <tr><td style="padding:16px 24px;background:#f1f8f4;color:#6b7f73;font-size:12px;line-height:18px;">
       You're getting this because you have a CampusNav account.
       To stop these emails, open CampusNav → Account → Settings and turn off <b>Email updates</b>.
     </td></tr>
    </table>
   </td></tr>
  </table></body></html>`;
}

module.exports = async (req, res) => {
  // The Android app calls this from outside the website, so allow it.
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") {
    // Opening this address in a browser runs a quick self-check.
    try {
      admin();
      return res
        .status(200)
        .json({
          ok: true,
          info: "Email sender is set up. The app sends with POST.",
        });
    } catch (e) {
      return res
        .status(500)
        .json({ ok: false, error: String(e?.message || e) });
    }
  }

  try {
    const { auth, db } = admin();

    // 1. Only admins may send.
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!token) return res.status(401).json({ error: "Not signed in" });
    const { uid } = await auth.verifyIdToken(token);
    const role = (await db.ref(`users/${uid}/role`).get()).val();
    if (role !== "admin")
      return res.status(403).json({ error: "Only admins can send emails" });

    // 2. What to send.
    const body =
      typeof req.body === "string"
        ? JSON.parse(req.body || "{}")
        : req.body || {};
    const subject = String(body.subject || "")
      .trim()
      .slice(0, 150);
    const message = String(body.message || "")
      .trim()
      .slice(0, 5000);
    if (!subject || !message)
      return res
        .status(400)
        .json({ error: "Subject and message are required" });
    const path = String(body.path || "/home");
    const buttonUrl = SITE + (path.startsWith("/") ? path : "/" + path);
    const buttonText = String(body.buttonText || "Open CampusNav").slice(0, 40);
    // Optional: only students of one university (no universityId = UNILAG).
    const onlyUni = /^[a-z]{2,12}$/.test(String(body.universityId || ""))
      ? String(body.universityId)
      : null;

    // 3. Who gets it.
    const [usersSnap, statusSnap] = await Promise.all([
      db.ref("users").get(),
      db.ref("userStatus").get(),
    ]);
    const users = usersSnap.val() || {};
    const statuses = statusSnap.val() || {};
    const now = Date.now();
    const seen = new Set();
    const recipients = [];
    for (const [id, u] of Object.entries(users)) {
      const email = String(u?.email || "")
        .trim()
        .toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || seen.has(email))
        continue;
      if (u?.settings?.emailNotifications === false) continue;
      if (onlyUni && (u?.universityId || "unilag") !== onlyUni) continue;
      const st = statuses[id];
      if (
        st &&
        (st.type === "banned" ||
          (st.type === "suspended" && (!st.until || st.until > now)))
      )
        continue;
      seen.add(email);
      recipients.push(email);
    }

    // 4. Stay inside Gmail's daily limit.
    const day = new Date().toISOString().slice(0, 10);
    const statsRef = db.ref(`emailStats/${day}`);
    const usedToday = (await statsRef.child("count").get()).val() || 0;
    const room = Math.max(0, DAILY_LIMIT - usedToday);
    const toSend = recipients.slice(0, room);
    if (!toSend.length) {
      return res.status(429).json({
        error: recipients.length
          ? `Today's email limit (${DAILY_LIMIT}) has been reached. Try again tomorrow.`
          : "No users with email updates turned on.",
        total: recipients.length,
      });
    }

    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 465),
      secure: Number(process.env.SMTP_PORT || 465) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
    const html = emailHtml({ title: subject, message, buttonText, buttonUrl });
    const text = `${subject}\n\n${message}\n\n${buttonText}: ${buttonUrl}\n\nTo stop these emails, turn off Email updates in CampusNav → Account → Settings.`;

    let sent = 0;
    for (let i = 0; i < toSend.length; i += BATCH) {
      const bcc = toSend.slice(i, i + BATCH);
      await transporter.sendMail({
        from: process.env.MAIL_FROM || process.env.SMTP_USER,
        to: process.env.SMTP_USER, // the sender; real recipients are hidden in BCC
        bcc,
        subject,
        text,
        html,
      });
      sent += bcc.length;
    }

    await statsRef.child("count").transaction((c) => (c || 0) + sent);
    await db
      .ref("emailLog")
      .push({ by: uid, at: now, subject, sent, total: recipients.length });

    return res.status(200).json({
      sent,
      total: recipients.length,
      remaining: recipients.length - sent,
    });
  } catch (e) {
    console.error("send-email failed", e);
    const msg = String(e?.message || e);
    if (
      /auth\/(id-token-expired|argument-error)|Decoding Firebase ID token/i.test(
        msg,
      )
    ) {
      return res.status(401).json({ error: "Please sign in again and retry." });
    }
    if (/Invalid login|535|EAUTH/i.test(msg)) {
      return res
        .status(500)
        .json({
          error:
            "Gmail rejected the login. Check SMTP_USER and SMTP_PASS in Vercel.",
        });
    }
    return res
      .status(500)
      .json({ error: "Email sending failed: " + msg.slice(0, 200) });
  }
};
