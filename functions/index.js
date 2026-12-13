/**
 * CampusNav Cloud Functions — server-side privacy & safety backstops.
 *
 * Requires the Firebase Blaze (pay-as-you-go) plan. The app works without
 * these functions, but then the items marked (server) in
 * docs/LAUNCH_SECURITY_CHECKLIST.md are NOT handled.
 *
 *  - cleanupDeletedUser   after an account is deleted, removes anything the
 *                         client could not reach and anonymises retained
 *                         moderation records.
 *  - deleteListingPhotos  removes a listing's photos from Cloudinary when the
 *                         listing is deleted (needs Cloudinary secrets).
 *  - recomputeRating    recalculates a listing's average after each rating.
 *  - syncBanToAuth        disables / re-enables the Firebase Auth account when
 *                         an admin bans / un-bans a user.
 *  - dailyPrivacyCleanup  purges chat messages 24 h after they were seen and
 *                         stale live locations.
 */
const {initializeApp} = require("firebase-admin/app");
const {getDatabase} = require("firebase-admin/database");
const {getAuth} = require("firebase-admin/auth");
const functionsV1 = require("firebase-functions/v1");
const {onValueDeleted, onValueWritten} = require("firebase-functions/v2/database");
const {onSchedule} = require("firebase-functions/v2/scheduler");
const {defineSecret, defineString} = require("firebase-functions/params");
const logger = require("firebase-functions/logger");
const {Buffer} = require("node:buffer");

initializeApp();
const db = () => getDatabase();

const CLOUDINARY_CLOUD = defineString("CLOUDINARY_CLOUD_NAME", {default: "gmrrkmhq"});
const CLOUDINARY_KEY = defineSecret("CLOUDINARY_API_KEY");
const CLOUDINARY_SECRET = defineSecret("CLOUDINARY_API_SECRET");

const DAY_MS = 24 * 60 * 60 * 1000;
// Shared positions untouched for this long are removed (abandoned devices).
const LIVE_STALE_MS = 30 * DAY_MS;

/**
 * Builds a multi-path update that nulls every child of `node` matching `fn`.
 * @param {object} updates multi-path update being built
 * @param {string} base path prefix
 * @param {object} node snapshot value
 * @param {function} fn predicate (key, value) => boolean
 */
function nullWhere(updates, base, node, fn) {
  Object.entries(node || {}).forEach(([k, v]) => {
    if (fn(k, v)) updates[`${base}/${k}`] = null;
  });
}

// ── 1. Account deletion backstop ───────────────────────────────────────────
exports.cleanupDeletedUser = functionsV1.auth.user().onDelete(async (user) => {
  const uid = user.uid;
  const root = db().ref();
  const get = async (p) => (await root.child(p).get()).val() || {};
  const updates = {};

  // Own nodes (normally already removed by the app)
  [
    "users", "publicProfiles", "pushTokens", "locations", "liveLocations", "presence",
    "friends", "friendRequests", "blocks", "blockedBy", "unread",
    "bookmarks", "recentlyViewed", "subscriptions",
  ].forEach((n) => {
    updates[`${n}/${uid}`] = null;
  });

  // References to the user inside other users' nodes
  const [friends, friendRequests, blocks, unread, chats, services,
    lostFound, pending, ratings, reports, approved] = await Promise.all([
    get("friends"), get("friendRequests"), get("blocks"), get("unread"),
    get("chats"), get("services"), get("lostFoundItems"),
    get("pendingLocations"), get("ratings"), get("reports"),
    get("approvedLocations"),
  ]);
  Object.keys(friends).forEach((o) => {
    if (friends[o] && friends[o][uid]) updates[`friends/${o}/${uid}`] = null;
  });
  Object.keys(friendRequests).forEach((o) => {
    if (friendRequests[o] && friendRequests[o][uid]) updates[`friendRequests/${o}/${uid}`] = null;
  });
  Object.keys(blocks).forEach((o) => {
    if (blocks[o] && blocks[o][uid]) updates[`blocks/${o}/${uid}`] = null;
  });
  Object.keys(unread).forEach((o) => {
    if (unread[o] && unread[o][uid] !== undefined) updates[`unread/${o}/${uid}`] = null;
  });
  // Every conversation the user took part in (including ex-friends)
  nullWhere(updates, "chats", chats, (id) => id.split("_").includes(uid));
  nullWhere(updates, "services", services, (id, v) => v && v.userId === uid);
  nullWhere(updates, "lostFoundItems", lostFound, (id, v) => v && v.reporterId === uid);
  nullWhere(updates, "pendingLocations", pending, (id, v) => v && v.submittedBy === uid);
  Object.keys(ratings).forEach((sid) => {
    if (ratings[sid] && ratings[sid][uid]) updates[`ratings/${sid}/${uid}`] = null;
  });

  // Retained records: keep, but separate from the person where possible
  Object.entries(reports).forEach(([id, r]) => {
    if (r && r.reporterId === uid) updates[`reports/${id}/reporterId`] = "deleted-user";
  });
  Object.entries(approved).forEach(([id, l]) => {
    if (l && l.submittedBy === uid) {
      updates[`approvedLocations/${id}/submittedBy`] = "deleted-user";
      updates[`approvedLocations/${id}/submitterName`] = null;
      updates[`approvedLocations/${id}/submittedByEmail`] = null;
    }
  });

  await root.update(updates);
  logger.info("cleanupDeletedUser done", {uid, paths: Object.keys(updates).length});
});

// ── 2. Cloudinary photo removal when a listing is deleted ─────────────────
/**
 * Extracts a Cloudinary public_id from a delivery URL.
 * @param {string} url secure_url returned at upload time
 * @return {string|null} public id
 */
function publicIdFromUrl(url) {
  const m = /\/upload\/(?:v\d+\/)?(.+)\.[a-z0-9]+$/i.exec(url || "");
  return m ? m[1] : null;
}

exports.deleteListingPhotos = onValueDeleted(
  {ref: "/services/{serviceId}", secrets: [CLOUDINARY_KEY, CLOUDINARY_SECRET]},
  async (event) => {
    const listing = event.data.val() || {};
    const ids = (listing.photos || []).map(publicIdFromUrl).filter(Boolean);
    if (!ids.length) return;
    const qs = ids.map((id) => `public_ids[]=${encodeURIComponent(id)}`).join("&");
    const auth = Buffer.from(`${CLOUDINARY_KEY.value()}:${CLOUDINARY_SECRET.value()}`).toString("base64");
    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD.value()}/resources/image/upload?${qs}`,
      {method: "DELETE", headers: {Authorization: `Basic ${auth}`}},
    );
    if (!res.ok) {
      logger.error("Cloudinary delete failed", {status: res.status, serviceId: event.params.serviceId});
    } else {
      logger.info("Cloudinary photos deleted", {count: ids.length, serviceId: event.params.serviceId});
    }
  },
);

// ── 2b. Rating averages recomputed on the server ──────────────────────────
// The app also writes the average (so it works without Functions), but any
// signed-in user can write it within 1–5; this overwrites it with the true value.
exports.recomputeRating = onValueWritten("/ratings/{serviceId}/{uid}", async (event) => {
  const sid = event.params.serviceId;
  const all = (await db().ref(`ratings/${sid}`).get()).val() || {};
  const stars = Object.values(all)
    .map((r) => Number(r && r.stars))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 5);
  const svc = db().ref(`services/${sid}`);
  if (!(await svc.child("userId").get()).exists()) return;
  await svc.update({
    rating: stars.length ? Math.round((stars.reduce((a, b) => a + b, 0) / stars.length) * 10) / 10 : null,
    ratingCount: stars.length || null,
  });
});

// ── 3. Bans also disable the sign-in account ──────────────────────────────
exports.syncBanToAuth = onValueWritten("/userStatus/{uid}", async (event) => {
  const after = event.data.after.val();
  const uid = event.params.uid;
  const banned = !!after && after.type === "banned";
  try {
    await getAuth().updateUser(uid, {disabled: banned});
    if (banned) await getAuth().revokeRefreshTokens(uid);
    logger.info("syncBanToAuth", {uid, banned});
  } catch (e) {
    logger.warn("syncBanToAuth failed (user may be deleted)", {uid, error: String(e)});
  }
});

// ── 4. Daily retention clean-up ───────────────────────────────────────────
exports.dailyPrivacyCleanup = onSchedule(
  {schedule: "every day 03:00", timeZone: "Africa/Lagos"},
  async () => {
    const root = db().ref();
    const now = Date.now();
    const updates = {};

    const chats = (await root.child("chats").get()).val() || {};
    Object.entries(chats).forEach(([chatId, chat]) => {
      Object.entries((chat && chat.messages) || {}).forEach(([mid, m]) => {
        if (m && typeof m.seenAt === "number" && m.seenAt < now - 2 * DAY_MS) {
          updates[`chats/${chatId}/messages/${mid}`] = null;
        }
      });
    });

    // Live positions are stored at locations/{uid} (same node as admin campus
    // places, which always have a "name" and are skipped).
    const live = (await root.child("locations").get()).val() || {};
    Object.entries(live).forEach(([uid, l]) => {
      if (!l || typeof l !== "object" || l.name !== undefined || l.status !== undefined) return;
      if (typeof l.latitude !== "number" || typeof l.longitude !== "number") return;
      if (typeof l.updatedAt !== "number" || l.updatedAt < now - LIVE_STALE_MS) {
        updates[`locations/${uid}`] = null;
      }
    });

    if (Object.keys(updates).length) await root.update(updates);
    logger.info("dailyPrivacyCleanup", {removed: Object.keys(updates).length});
  },
);