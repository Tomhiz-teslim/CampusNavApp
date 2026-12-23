// lib/accountDeletion.ts
// ─────────────────────────────────────────────────────────────────────────────
// Complete account deletion, shared by web and Android.
//
//   1. Re-authenticate (Firebase requires a recent sign-in to delete a user).
//   2. Delete / detach every personal record the user can reach under the
//      database rules (see DELETION_MAP below for what happens to each node).
//   3. Delete the Firebase Authentication account.
//
// The Cloud Function `cleanupDeletedUser` (functions/index.js) runs after
// step 3 as a server-side backstop: it removes anything the client could not
// reach (e.g. old conversations with people who are no longer friends,
// Cloudinary photos) and anonymises retained moderation records.
// ─────────────────────────────────────────────────────────────────────────────
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  deleteUser,
  EmailAuthProvider,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
} from "firebase/auth";
import {
  equalTo,
  get,
  onDisconnect,
  orderByChild,
  query,
  ref,
  update,
} from "firebase/database";
import { Platform } from "react-native";
import { syncAggregate } from "../components/RateService";
import { auth, database } from "./firebase";
import { LIVE_LOCATIONS } from "./privacy";
import { getGoogleIdTokenNative } from "./nativeGoogleSignIn";

/** Documentation of what happens to each node (shown in docs + used in tests). */
export const DELETION_MAP = {
  deleted: [
    "users/{uid} (profile, photo, settings, consents)",
    "publicProfiles/{uid}",
    "pushTokens/{uid}",
    "locations/{uid} (live location)",
    "presence/{uid}",
    "friends/{uid} and the matching friends/{other}/{uid} entries",
    "friendRequests/{uid} and requests the user sent",
    "blocks/{uid} and blockedBy/{other}/{uid}; blockedBy/{uid}",
    "unread/{uid} and unread/{friend}/{uid}",
    "chats/{chatId} for every conversation with current friends / pending requests",
    "bookmarks/{uid}, recentlyViewed/{uid}, subscriptions/{uid}",
    "services/* owned by the user (listing removed)",
    "ratings/*/{uid} (aggregates recalculated)",
    "lostFoundItems/* posted by the user",
    "pendingLocations/* submitted by the user",
    "Local device data: recent searches, travel-mode preference",
    "Firebase Authentication account",
  ],
  retained: [
    "paymentRequests/{serviceId} and paymentHistory/{serviceId} — accounting records (retention period: see Privacy Policy)",
    "consentLog/{uid} — proof of consent (retention period: see Privacy Policy)",
    "reports/* made by or about the user — safety; reporter ID anonymised by the server function",
    "userStatus/{uid}, moderationLog/* — prevents banned users re-registering abuse; admin-only",
    "approvedLocations/* — public campus places the user suggested (submitter name removed by the server function)",
  ],
};

export type DeletionProgress = (step: string) => void;

export async function reauthenticate(password?: string) {
  const user = auth.currentUser;
  if (!user) throw new Error("You're not signed in.");
  const providers = user.providerData.map((p) => p.providerId);

  if (providers.includes("password")) {
    if (!password) throw new Error("Enter your password to confirm.");
    const cred = EmailAuthProvider.credential(user.email ?? "", password);
    await reauthenticateWithCredential(user, cred);
    return;
  }
  if (providers.includes("google.com")) {
    if (Platform.OS !== "web") {
      // Android/iOS: confirm with the phone's Google account picker.
      const idToken = await getGoogleIdTokenNative();
      if (!idToken) {
        const err: any = new Error("Google confirmation was cancelled.");
        err.code = "auth/popup-closed-by-user";
        throw err;
      }
      await reauthenticateWithCredential(user, GoogleAuthProvider.credential(idToken));
      return;
    }
    await reauthenticateWithPopup(user, new GoogleAuthProvider());
    return;
  }
  throw new Error("Unsupported sign-in method. Please contact support to delete your account.");
}

async function safeVal(path: string) {
  try {
    return (await get(ref(database, path))).val();
  } catch {
    return null;
  }
}
async function safeQuery(path: string, child: string, uid: string) {
  try {
    return (await get(query(ref(database, path), orderByChild(child), equalTo(uid)))).val();
  } catch {
    return null;
  }
}

/** Applies one group of deletions; a failure in one group doesn't stop the others. */
async function apply(group: string, updates: Record<string, null>, failures: string[]) {
  if (!Object.keys(updates).length) return;
  try {
    await update(ref(database), updates);
  } catch (e: any) {
    // Retry path-by-path so one denied path doesn't block the rest.
    for (const [p, v] of Object.entries(updates)) {
      try {
        await update(ref(database), { [p]: v });
      } catch {
        failures.push(`${group}: ${p}`);
      }
    }
  }
}

/**
 * Deletes the signed-in user's data and account. Call reauthenticate() first.
 * Returns the list of paths that could not be removed client-side (the server
 * function retries these).
 */
export async function deleteMyAccount(onProgress: DeletionProgress = () => {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("You're not signed in.");
  const uid = user.uid;
  const failures: string[] = [];

  onProgress("Collecting your data…");
  // Stop presence / typing / location handlers re-creating records after deletion.
  await onDisconnect(ref(database, `presence/${uid}`)).cancel().catch(() => {});
  await onDisconnect(ref(database, `${LIVE_LOCATIONS}/${uid}`)).cancel().catch(() => {});

  const friends: Record<string, any> = (await safeVal(`friends/${uid}`)) || {};
  const requestsIn: Record<string, any> = (await safeVal(`friendRequests/${uid}`)) || {};
  const blocks: Record<string, any> = (await safeVal(`blocks/${uid}`)) || {};
  const services: Record<string, any> = (await safeQuery("services", "userId", uid)) || {};
  const lostFound: Record<string, any> = (await safeQuery("lostFoundItems", "reporterId", uid)) || {};
  const pending: Record<string, any> = (await safeQuery("pendingLocations", "submittedBy", uid)) || {};
  const allRatings: Record<string, any> = (await safeVal("ratings")) || {};

  // 1 — conversations and social graph
  onProgress("Deleting conversations and friends…");
  const social: Record<string, null> = {};
  const contacts = new Set([...Object.keys(friends), ...Object.keys(requestsIn)]);
  contacts.forEach((other) => {
    social[`chats/${[uid, other].sort().join("_")}`] = null;
    social[`unread/${other}/${uid}`] = null;
  });
  Object.entries(friends).forEach(([other, v]: any) => {
    social[`friends/${other}/${uid}`] = null;
    if (v?.status === "pending_sent") social[`friendRequests/${other}/${uid}`] = null;
  });
  Object.keys(blocks).forEach((other) => (social[`blockedBy/${other}/${uid}`] = null));
  await apply("social", social, failures);

  // 2 — content the user published
  onProgress("Removing your listings and posts…");
  const content: Record<string, null> = {};
  Object.keys(services).forEach((id) => (content[`services/${id}`] = null));
  Object.keys(lostFound).forEach((id) => (content[`lostFoundItems/${id}`] = null));
  Object.keys(pending).forEach((id) => (content[`pendingLocations/${id}`] = null));
  const ratedServices: string[] = [];
  Object.entries(allRatings).forEach(([sid, byUser]: any) => {
    if (byUser && byUser[uid]) {
      content[`ratings/${sid}/${uid}`] = null;
      if (!services[sid]) ratedServices.push(sid);
    }
  });
  await apply("content", content, failures);
  await Promise.all(ratedServices.map((sid) => syncAggregate(sid).catch(() => {})));

  // 3 — the user's own nodes
  onProgress("Deleting your profile…");
  await apply(
    "own",
    {
      [`${LIVE_LOCATIONS}/${uid}`]: null,
      [`locationShare/${uid}`]: null,
      [`presence/${uid}`]: null,
      [`friends/${uid}`]: null,
      [`friendRequests/${uid}`]: null,
      [`blocks/${uid}`]: null,
      [`blockedBy/${uid}`]: null,
      [`unread/${uid}`]: null,
      [`bookmarks/${uid}`]: null,
      [`recentlyViewed/${uid}`]: null,
      [`subscriptions/${uid}`]: null,
      [`pushTokens/${uid}`]: null,
      [`publicProfiles/${uid}`]: null,
    },
    failures,
  );
  // Free the username so someone else can use it.
  try {
    const uname = (await get(ref(database, `users/${uid}/username`))).val();
    if (typeof uname === "string" && uname) {
      await apply("username", { [`usernames/${uname}`]: null }, failures);
    }
  } catch {}
  // users/{uid} last: rules for other paths may look at it.
  await apply("profile", { [`users/${uid}`]: null }, failures);

  // 4 — device data
  await AsyncStorage.multiRemove(["recentSearches", "travelMode"]).catch(() => {});

  // 5 — the sign-in account itself
  onProgress("Deleting your sign-in account…");
  await deleteUser(user);

  return { failures };
}