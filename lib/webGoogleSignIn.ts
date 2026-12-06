// lib/webGoogleSignIn.ts
import { GoogleAuthProvider, signInWithPopup } from "firebase/auth";
import { get, ref, set } from "firebase/database";
import { auth, database } from "./firebase";

// Web only. Returns the user, or null if they closed the popup.
export async function signInWithGoogleWeb() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  let user;
  try {
    user = (await signInWithPopup(auth, provider)).user;
  } catch (e: any) {
    switch (e?.code) {
      case "auth/popup-closed-by-user":
      case "auth/cancelled-popup-request":
        return null;
      case "auth/popup-blocked":
        throw new Error("Your browser blocked the sign-in popup. Allow popups for this site and try again.");
      case "auth/unauthorized-domain":
        throw new Error("This website isn't authorized in Firebase yet (Authentication > Settings > Authorized domains).");
      case "auth/operation-not-allowed":
        throw new Error("Google sign-in isn't enabled in Firebase (Authentication > Sign-in method).");
      default:
        throw new Error(e?.message || "Google sign-in failed. Please try again.");
    }
  }

  // First time with Google: create the profile record the app reads.
  try {
    const profileRef = ref(database, `users/${user.uid}`);
    const snap = await get(profileRef);
    if (!snap.exists()) {
      await set(profileRef, {
        fullName: user.displayName ?? "",
        name: user.displayName ?? "",
        email: user.email ?? "",
        provider: "google",
        createdAt: Date.now(),
      });
    }
  } catch (err) {
    console.log("Could not create profile record:", err);
  }

  return user;
}