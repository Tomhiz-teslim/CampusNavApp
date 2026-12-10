/**
 * One-off data migration for the CampusNav privacy update.
 *
 *   cd functions && npm install
 *   export GOOGLE_APPLICATION_CREDENTIALS=/secure/path/service-account.json
 *   node scripts/migrate-privacy.js            # dry run: prints what would change
 *   node scripts/migrate-privacy.js --apply    # performs the changes
 *
 * Run it ONCE, just BEFORE deploying database.rules.json. Never commit the
 * service-account file or bundle it with the app.
 *
 * What it does:
 *  1. Deletes users' live GPS positions that were stored in `locations/{uid}`
 *     (mixed in with campus places). They now live in `liveLocations/{uid}`.
 *  2. Builds `publicProfiles/{uid}` (name + photo only) from `users/{uid}`.
 *  3. Moves `users/{uid}/pushToken` to `pushTokens/{uid}`.
 *  4. Builds `adminUids` from users whose role is "admin".
 *  5. Removes submitter email addresses from public `approvedLocations`.
 *  6. Sets location sharing OFF for every user (it used to default to ON).
 */
const {initializeApp, applicationDefault} = require("firebase-admin/app");
const {getDatabase} = require("firebase-admin/database");

const APPLY = process.argv.includes("--apply");
initializeApp({
  credential: applicationDefault(),
  databaseURL: "https://campusnavapp-e8c4b-default-rtdb.firebaseio.com",
});

async function main() {
  const root = getDatabase().ref();
  const val = async (p) => (await root.child(p).get()).val() || {};
  const updates = {};
  const counts = {liveRemoved: 0, profiles: 0, tokens: 0, admins: 0, emailsStripped: 0, sharingOff: 0};

  const [users, locations, approved] = await Promise.all([val("users"), val("locations"), val("approvedLocations")]);

  // 1. live positions mixed into `locations` (keyed by a user id, no name)
  Object.entries(locations).forEach(([key, v]) => {
    if (users[key] && v && !v.name && typeof v.latitude === "number") {
      updates[`locations/${key}`] = null;
      counts.liveRemoved++;
    }
  });

  Object.entries(users).forEach(([uid, u]) => {
    if (!u) return;
    const name = String(u.fullName || u.name || "").slice(0, 80);
    // 2. public profile
    updates[`publicProfiles/${uid}`] = {
      fullName: name,
      name,
      photoBase64: u.photoBase64 || null,
      updatedAt: Date.now(),
    };
    counts.profiles++;
    // 3. push token
    if (u.pushToken) {
      updates[`pushTokens/${uid}`] = u.pushToken;
      updates[`users/${uid}/pushToken`] = null;
      counts.tokens++;
    }
    // 4. admin directory
    if (u.role === "admin") {
      updates[`adminUids/${uid}`] = true;
      counts.admins++;
    }
    // 6. sharing off by default
    if (!u.settings || u.settings.locationSharingEnabled !== false) {
      updates[`users/${uid}/settings/locationSharingEnabled`] = false;
      counts.sharingOff++;
    }
  });

  // 5. emails in public approved locations
  Object.entries(approved).forEach(([id, l]) => {
    if (l && l.submittedByEmail) {
      updates[`approvedLocations/${id}/submittedByEmail`] = null;
      counts.emailsStripped++;
    }
  });

  console.log(APPLY ? "Applying:" : "Dry run (add --apply to write):", counts);
  if (APPLY) {
    await root.update(updates);
    console.log("Done.");
  }
}

main().then(() => process.exit(0)).catch((e) => {
  console.error(e);
  process.exit(1);
});