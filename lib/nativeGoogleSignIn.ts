// lib/nativeGoogleSignIn.ts
// Android/iOS "Continue with Google". Opens the phone's own Google account
// picker, then signs in to Firebase with the token Google returns.
// Needs an app build that includes @react-native-google-signin (eas build);
// on older installs it shows a friendly "please update" message instead of crashing.
import { GoogleAuthProvider, signInWithCredential } from "firebase/auth";
import { get, ref, set } from "firebase/database";
import { auth, database } from "./firebase";
import { syncPublicProfile } from "./privacy";

// Firebase → Authentication → Sign-in method → Google → Web SDK configuration → Web client ID
const WEB_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
  "774788717790-sa7gi4tttgc5ne6budsibs2jaqc41u7p.apps.googleusercontent.com";

function loadGoogleSignin(): any | null {
  try {
    // Loaded only when the button is tapped, so older app builds without the
    // native module never crash on start-up.
    return require("@react-native-google-signin/google-signin");
  } catch {
    return null;
  }
}

// Opens the Google account picker and returns Google's ID token,
// or null if the user closed the picker. Used for sign-in and for
// confirming identity before deleting an account.
export async function getGoogleIdTokenNative(): Promise<string | null> {
  const mod = loadGoogleSignin();
  const GoogleSignin = mod?.GoogleSignin;
  if (!GoogleSignin) {
    throw new Error(
      "Google sign-in needs the newest version of CampusNav. Please update the app, or sign in with email.",
    );
  }

  GoogleSignin.configure({ webClientId: WEB_CLIENT_ID });

  let idToken: string | undefined;
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const res: any = await GoogleSignin.signIn();
    if (res?.type === "cancelled") return null;
    idToken = res?.data?.idToken ?? res?.idToken;
  } catch (e: any) {
    const codes = mod.statusCodes || {};
    if (e?.code === codes.SIGN_IN_CANCELLED) return null;
    if (e?.code === codes.IN_PROGRESS) return null;
    if (e?.code === codes.PLAY_SERVICES_NOT_AVAILABLE) {
      throw new Error("Google Play Services is missing or out of date on this phone.");
    }
    if (String(e?.code) === "10" || /DEVELOPER_ERROR/i.test(String(e?.message))) {
      throw new Error(
        "Google sign-in isn't set up for this app build yet (SHA-1 / client ID). Please sign in with email for now.",
      );
    }
    throw new Error(e?.message || "Google sign-in failed. Please try again.");
  }

  if (!idToken) throw new Error("Google didn't return a sign-in token. Please try again.");
  return idToken;
}

// Returns the user, or null if they closed the Google account picker.
export async function signInWithGoogleNative() {
  const idToken = await getGoogleIdTokenNative();
  if (!idToken) return null;

  const { user } = await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));

  // First time with Google: create the profile record the app reads
  // (same as the website version in lib/webGoogleSignIn.ts).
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
        // No consents yet: app/_layout.tsx sends the user to /consent first.
        settings: { locationSharingEnabled: false, notificationsEnabled: true },
        needsUniversity: true,
      });
    }
    await syncPublicProfile(user.uid);
  } catch (err) {
    console.log("Could not create profile record:", err);
  }

  return user;
}