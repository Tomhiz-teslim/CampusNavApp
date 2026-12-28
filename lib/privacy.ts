// lib/privacy.ts
// ─────────────────────────────────────────────────────────────────────────────
// Privacy helpers shared by web + Android:
//  • live-location storage (liveLocations/{uid}, separate from campus places)
//  • public profile (the ONLY profile data other users can read)
//  • location-sharing preference (one setting used by Home AND Settings)
//  • "Download my data" export (NDPA right of access / portability)
// ─────────────────────────────────────────────────────────────────────────────
import { Platform, Share } from "react-native";
import {
  equalTo,
  get,
  limitToLast,
  orderByChild,
  query,
  ref,
  remove,
  set,
  update,
} from "firebase/database";
import { auth, database } from "./firebase";
import { makeThumb } from "./imageResize";
import { universityIdFromProfile } from "./universities";

/** Database node holding friends' live positions. NEVER the same as campus places. */
// Same place the original app stored friends' positions: locations/{uid}.
export const LIVE_LOCATIONS = "locations";

/** Minimum gap between two live-location uploads while sharing.
 *  0 = upload on every GPS update, as the app did originally. */
export const LIVE_SHARE_MIN_INTERVAL_MS = 0;
/** Friends stay on the map at their last shared position (as originally),
 *  until they turn sharing off, sign out or delete their account. */
export const LIVE_LOCATION_STALE_MS = Number.POSITIVE_INFINITY;

export async function clearLiveLocation(uid = auth.currentUser?.uid) {
  if (!uid) return;
  try {
    await remove(ref(database, `${LIVE_LOCATIONS}/${uid}`));
  } catch {}
}

/** Saves the user's choice so Home and Settings always agree. Default is OFF. */
export async function setLocationSharingPreference(uid: string, enabled: boolean) {
  await update(ref(database, `users/${uid}/settings`), {
    locationSharingEnabled: enabled,
    locationSharingUpdatedAt: Date.now(),
  });
  if (!enabled) await clearLiveLocation(uid);
}

export const LOCATION_SHARING_EXPLAINER =
  "Your accepted friends will be able to see where you are on the map while CampusNav is open.\n\n" +
  "• Only friends you have accepted can see it — not other users.\n" +
  "• Friends see your last shared position until you turn sharing off or sign out.\n" +
  "• You can turn it off at any time, and your shared location is deleted straight away.\n" +
  "• We don't keep a history of where you've been.";

// ── Public profile ──────────────────────────────────────────────────────────
/**
 * Copies the fields other users are allowed to see into publicProfiles/{uid}.
 * Email, matric number, phone, faculty, settings and role stay private in
 * users/{uid}, which only the owner and administrators can read.
 */
export async function syncPublicProfile(uid = auth.currentUser?.uid, profile?: any) {
  if (!uid) return;
  try {
    const p = profile ?? (await get(ref(database, `users/${uid}`))).val() ?? {};
    const name = (p.fullName || p.name || auth.currentUser?.displayName || "").toString().slice(0, 80);
    // Everyone downloads public profiles, so they get a small thumbnail, not
    // the full photo. Made once and kept at users/{uid}/photoThumb.
    let photo: string | null = null;
    if (p.photoBase64) {
      photo = p.photoThumb || null;
      if (!photo) {
        photo = await makeThumb(p.photoBase64);
        if (photo) {
          await update(ref(database, `users/${uid}`), { photoThumb: photo }).catch(() => {});
        } else {
          photo = p.photoBase64; // couldn't shrink it here: use the photo as before
        }
      }
    }
    await set(ref(database, `publicProfiles/${uid}`), {
      fullName: name,
      name,
      photoBase64: photo,
      // Shown next to the name when someone adds them, so people with similar
      // names at different schools aren't mixed up.
      universityId: universityIdFromProfile(p),
      updatedAt: Date.now(),
    });
  } catch (e) {
    if (__DEV__) console.log("[privacy] public profile sync failed", e);
  }
}

// ── Data export (right of access / portability) ─────────────────────────────
async function val(path: string) {
  try {
    return (await get(ref(database, path))).val();
  } catch {
    return null;
  }
}
async function q(path: string, child: string, uid: string) {
  try {
    return (await get(query(ref(database, path), orderByChild(child), equalTo(uid)))).val();
  } catch {
    return null;
  }
}

export async function buildMyDataExport() {
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in first.");
  const uid = user.uid;

  const friends = (await val(`friends/${uid}`)) || {};
  const chats: Record<string, any> = {};
  for (const other of Object.keys(friends)) {
    const chatId = [uid, other].sort().join("_");
    try {
      const snap = await get(query(ref(database, `chats/${chatId}/messages`), limitToLast(200)));
      if (snap.exists()) chats[chatId] = snap.val();
    } catch {}
  }

  const services = (await q("services", "userId", uid)) || {};
  const paymentRequests: Record<string, any> = {};
  const paymentHistory: Record<string, any> = {};
  for (const sid of Object.keys(services)) {
    const pr = await val(`paymentRequests/${sid}`);
    if (pr) paymentRequests[sid] = pr;
    const ph = await val(`paymentHistory/${sid}`);
    if (ph) paymentHistory[sid] = ph;
  }

  return {
    exportedAt: new Date().toISOString(),
    note:
      "This file contains the personal data CampusNav holds about your account. Keep it somewhere safe.",
    account: {
      uid,
      email: user.email,
      emailVerified: user.emailVerified,
      createdAt: user.metadata?.creationTime ?? null,
      lastSignIn: user.metadata?.lastSignInTime ?? null,
      providers: user.providerData.map((p) => p.providerId),
    },
    profile: await val(`users/${uid}`),
    publicProfile: await val(`publicProfiles/${uid}`),
    consentHistory: await val(`consentLog/${uid}`),
    liveLocation: await val(`${LIVE_LOCATIONS}/${uid}`),
    locationSharingChoice: await val(`locationShare/${uid}`),
    presence: await val(`presence/${uid}`),
    friends,
    friendRequestsReceived: await val(`friendRequests/${uid}`),
    blocks: await val(`blocks/${uid}`),
    chats,
    bookmarks: await val(`bookmarks/${uid}`),
    recentlyViewed: await val(`recentlyViewed/${uid}`),
    services,
    subscription: await val(`subscriptions/${uid}`),
    paymentRequests,
    paymentHistory,
    lostAndFoundPosts: await q("lostFoundItems", "reporterId", uid),
    locationSuggestions: await q("pendingLocations", "submittedBy", uid),
    reportsYouMade: await q("reports", "reporterId", uid),
    accountStatus: await val(`userStatus/${uid}`),
  };
}

/** Builds the export and hands it to the user (download on web, file picker on Android). */
export async function downloadMyData(): Promise<string> {
  const data = await buildMyDataExport();
  const json = JSON.stringify(data, null, 2);
  const fileName = `campusnav-my-data-${new Date().toISOString().slice(0, 10)}.json`;

  if (Platform.OS === "web") {
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return "Your data file has been downloaded.";
  }

  if (Platform.OS === "android") {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const FS = require("expo-file-system/legacy");
      const perm = await FS.StorageAccessFramework.requestDirectoryPermissionsAsync();
      if (perm.granted) {
        const uri = await FS.StorageAccessFramework.createFileAsync(
          perm.directoryUri,
          fileName.replace(/\.json$/, ""),
          "application/json",
        );
        await FS.writeAsStringAsync(uri, json, { encoding: FS.EncodingType.UTF8 });
        return "Your data file has been saved to the folder you chose.";
      }
      return "No folder chosen — nothing was saved.";
    } catch (e) {
      if (__DEV__) console.log("[privacy] SAF export failed, falling back to share", e);
    }
  }

  await Share.share({ title: fileName, message: json });
  return "Choose where to save or send your data.";
}