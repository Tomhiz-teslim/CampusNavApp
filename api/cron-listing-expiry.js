// api/cron-listing-expiry.js — runs once a day (see "crons" in vercel.json).
//
// Emails listing owners:
//   • 3 days before their listing expires  → "Your listing expires soon"
//   • once it has expired                   → "Your listing has expired — renew"
// Each email is sent once per expiry date (listingEmailNotices/{serviceId}),
// so nobody gets the same email every day. These are about the owner's own
// listing, so they are sent even if "Email updates" is switched off.
//
// Vercel settings used: CRON_SECRET (Vercel sends it automatically to cron
// jobs), SMTP_*, MAIL_FROM, FIREBASE_*, SITE_URL.
const nodemailer = require("nodemailer");
const { admin, SITE, SUBSCRIPTION_FEE } = require("./_paystack");

const DAY = 24 * 60 * 60 * 1000;
const REMIND_BEFORE_MS = 3 * DAY;
// Don't email about listings that expired long ago (e.g. old test listings).
const EXPIRED_EMAIL_WINDOW_MS = 14 * DAY;
const DAILY_LIMIT = Number(process.env.EMAIL_DAILY_LIMIT || 450);

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

function emailHtml({ title, lines, buttonText, buttonUrl }) {
  const body = lines.map((l) => `<p style="margin:0 0 12px">${esc(l)}</p>`).join("");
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
       <div style="margin-top:12px;">
         <a href="${esc(buttonUrl)}" style="display:inline-block;background:#1a5c38;color:#ffffff;text-decoration:none;font-weight:bold;padding:13px 22px;border-radius:12px;">${esc(buttonText)}</a>
       </div>
     </td></tr>
     <tr><td style="padding:16px 24px;background:#f1f8f4;color:#6b7f73;font-size:12px;line-height:18px;">
       You're getting this because you have a service listing on CampusNav.
     </td></tr>
    </table>
   </td></tr>
  </table></body></html>`;
}

const fmtDate = (ms) =>
  new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

module.exports = async (req, res) => {
  // Only Vercel's scheduler (or someone with the secret) may run this.
  const secret = process.env.CRON_SECRET;
  if (!secret) return res.status(500).json({ ok: false, error: "CRON_SECRET is missing in Vercel." });
  if ((req.headers.authorization || "") !== `Bearer ${secret}`) {
    return res.status(401).json({ ok: false, error: "Not allowed" });
  }

  try {
    const { db } = admin();
    const now = Date.now();
    const [servicesSnap, usersSnap, statusSnap, noticesSnap] = await Promise.all([
      db.ref("services").get(),
      db.ref("users").get(),
      db.ref("userStatus").get(),
      db.ref("listingEmailNotices").get(),
    ]);
    const services = servicesSnap.val() || {};
    const users = usersSnap.val() || {};
    const statuses = statusSnap.val() || {};
    const notices = noticesSnap.val() || {};

    const day = new Date().toISOString().slice(0, 10);
    const statsRef = db.ref(`emailStats/${day}`);
    let room = Math.max(0, DAILY_LIMIT - ((await statsRef.child("count").get()).val() || 0));

    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 465),
      secure: Number(process.env.SMTP_PORT || 465) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
    const renewUrl = `${SITE}/my-services`;
    const fee = `₦${SUBSCRIPTION_FEE.toLocaleString()}`;

    let reminded = 0;
    let expired = 0;
    let skipped = 0;
    for (const [id, svc] of Object.entries(services)) {
      if (room <= 0) break;
      const expiresAt = Number(svc?.expiresAt || 0);
      if (!expiresAt || !svc?.userId) continue; // never published
      const owner = users[svc.userId] || {};
      const email = String(owner.email || "").trim();
      const st = statuses[svc.userId];
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || st?.type === "banned") {
        skipped++;
        continue;
      }
      const sent = notices[id] || {};
      const name = String(svc.name || "your listing");
      const firstName = String(owner.fullName || owner.name || "").split(" ")[0];
      const hi = firstName ? `Hi ${firstName},` : "Hi,";

      let mail = null;
      let mark = null;
      if (expiresAt <= now && now - expiresAt <= EXPIRED_EMAIL_WINDOW_MS && sent.expiredFor !== expiresAt) {
        mail = {
          subject: `Your CampusNav listing "${name}" has expired`,
          title: "Your listing has expired",
          lines: [
            hi,
            `Your listing "${name}" expired on ${fmtDate(expiresAt)}, so students can no longer see it on CampusNav.`,
            `Renew for ${fee} to show it again for another 30 days. It only takes a minute — pay by card, bank transfer or USSD.`,
          ],
          buttonText: "Renew now",
        };
        mark = { expiredFor: expiresAt };
      } else if (
        svc.active &&
        expiresAt > now &&
        expiresAt - now <= REMIND_BEFORE_MS &&
        sent.reminderFor !== expiresAt
      ) {
        const daysLeft = Math.max(1, Math.ceil((expiresAt - now) / DAY));
        mail = {
          subject: `Your CampusNav listing expires in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`,
          title: "Your listing expires soon",
          lines: [
            hi,
            `Your listing "${name}" will stop showing to students on ${fmtDate(expiresAt)}.`,
            `Renew now for ${fee} to stay visible. Paying early adds 30 days on top of the time you have left, so you won't lose any days.`,
          ],
          buttonText: "Renew my listing",
        };
        mark = { reminderFor: expiresAt };
      }
      if (!mail) continue;

      try {
        await transporter.sendMail({
          from: process.env.MAIL_FROM || process.env.SMTP_USER,
          to: email,
          subject: mail.subject,
          text: `${mail.lines.join("\n\n")}\n\n${mail.buttonText}: ${renewUrl}`,
          html: emailHtml({ title: mail.title, lines: mail.lines, buttonText: mail.buttonText, buttonUrl: renewUrl }),
        });
        await db.ref(`listingEmailNotices/${id}`).update({ ...mark, at: now });
        room--;
        if (mark.expiredFor) expired++;
        else reminded++;
      } catch (e) {
        console.error("listing email failed", id, e?.message || e);
      }
    }

    if (reminded + expired > 0) {
      await statsRef.child("count").transaction((c) => (c || 0) + reminded + expired);
    }
    return res.status(200).json({ ok: true, reminded, expired, skipped });
  } catch (e) {
    console.error("cron-listing-expiry failed", e);
    return res.status(500).json({ ok: false, error: String(e?.message || e).slice(0, 300) });
  }
};