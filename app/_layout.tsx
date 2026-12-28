import "../lib/webViewport";
import "../lib/webAppMode";
import "../lib/webAlert";
import AlertHost from "../components/AlertHost";
import { useEffect, useRef, useState } from "react";
import { Stack, router, useRootNavigationState, useSegments } from "expo-router";

// Every back button in the app calls router.back(). When there's no screen to
// go back to (the app was opened on that page, or it just reloaded itself),
// that did nothing. Now it goes to the map instead.
try {
  const originalBack = router.back.bind(router);
  (router as any).back = () => {
    if (router.canGoBack()) originalBack();
    else router.replace("/home");
  };
} catch {}
import WebFrame from "../components/WebFrame";
import { auth, database } from "../lib/firebase";
import { onAuthStateChanged, type User } from "firebase/auth";
import { markReturningUser, signInRoute } from "../lib/returningUser";
import { onValue, ref, update } from "firebase/database";
import { consentIsCurrent, isRegistrationInProgress } from "../lib/legal";
import { isRestricted } from "../lib/moderation";
import SplashScreen from "./splash";
import ErrorBoundary from "./ErrorBoundary";
import InstallPrompt from "../components/InstallPrompt";
import NotifyPrompt from "../components/NotifyPrompt";

// Login/register: signed-in users get moved off these screens.
const AUTH_ROUTES = new Set(["login", "register"]);
// Screens a guest (not signed in) may open.
const GUEST_ROUTES = new Set([
  "login",
  "register",
  "home",
  "events",
  "cafeteria",
  "shuttle",
  "emergency",
  "campusdirectory",
  "about",
  "help-support",
  "legal",
  // Paystack returns here, sometimes in a browser sheet that doesn't share
  // the app's sign-in. The page only checks the payment by its reference.
  "payment-complete",
]);
// Screens a signed-in user may open before accepting the current policies
// (or while suspended), so they can read what they're agreeing to.
// delete-account stays reachable so nobody is blocked from erasing their data.
const GATE_ALLOWED_ROUTES = new Set(["consent", "legal", "suspended", "help-support", "delete-account"]);

export default function RootLayout() {
  const rootState = useRootNavigationState();
  const segments = useSegments();
  const didInitialRoute = useRef(false);

  const [user, setUser] = useState<User | null>(null);
  // `initializing` is true until Firebase has told us, at least once,
  // whether a session is persisted. We keep the splash screen up for
  // that whole window so nothing else can flash on screen first.
  const [initializing, setInitializing] = useState(true);

  // Keep the splash up for at least 5s regardless of how fast Firebase
  // resolves, so it doesn't just flash by on a fast connection.
  const [minTimeElapsed, setMinTimeElapsed] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setMinTimeElapsed(true), 1200);
    return () => clearTimeout(t);
  }, []);

  // Subscribe to auth state once. onAuthStateChanged fires immediately
  // with the persisted session (if any) on startup, then again on every
  // sign-in/sign-out — so this single listener drives all navigation.
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setInitializing(false);
    });
    return unsubscribe;
  }, []);

  // Policy acceptance + moderation status for the signed-in user.
  // null = still loading; the redirect effect waits for both.
  const [consentOk, setConsentOk] = useState<boolean | null>(null);
  const [restricted, setRestricted] = useState<boolean | null>(null);
  // New accounts choose their university once (app/choose-university.tsx).
  const [needsUniversity, setNeedsUniversity] = useState(false);
  useEffect(() => {
    if (!user) {
      setConsentOk(null);
      setRestricted(null);
      setNeedsUniversity(false);
      return;
    }
    // Admin → Users shows when each person was last in the app.
    update(ref(database, `users/${user.uid}`), { lastActiveAt: Date.now() }).catch(() => {});
    const unsubUni = onValue(
      ref(database, `users/${user.uid}/needsUniversity`),
      (snap) => setNeedsUniversity(snap.val() === true),
      () => setNeedsUniversity(false),
    );
    const unsubConsent = onValue(
      ref(database, `users/${user.uid}/consents`),
      (snap) => setConsentOk(consentIsCurrent(snap.val())),
      () => setConsentOk(true), // never lock someone out because of a read error
    );
    const unsubStatus = onValue(
      ref(database, `userStatus/${user.uid}`),
      (snap) => setRestricted(isRestricted(snap.val())),
      () => setRestricted(false),
    );
    return () => {
      unsubConsent();
      unsubStatus();
      unsubUni();
    };
  }, [user?.uid]);

  // Redirect based on auth state, but only after the router is mounted
  // and the initial auth check has resolved — this is what prevents the
  // flicker between splash/login/home on cold start.
  useEffect(() => {
    if (!rootState?.key || initializing || !minTimeElapsed) return;

    const currentRoute: string = segments[0] ?? "";
    const onAuthRoute = AUTH_ROUTES.has(currentRoute);
    // The app opens on "/" which redirects to the splash route; signed-in
    // users have to be moved on from there too.
    const onEntryRoute =
      currentRoute === "" || currentRoute === "splash" || currentRoute === "(tabs)";
    const guestAllowed = GUEST_ROUTES.has(currentRoute);
    const firstRun = !didInitialRoute.current;
    didInitialRoute.current = true;
    if (user) markReturningUser();

    if (!user && !guestAllowed) {
      // Guest: first landing goes to the map; other protected screens ask for
      // sign-in — Log In for people who've had an account here, else Sign Up.
      router.replace(firstRun ? "/home" : signInRoute());
    } else if (user && restricted === true && !GATE_ALLOWED_ROUTES.has(currentRoute)) {
      // Suspended / banned: enforced by database rules too, this is the UI side.
      router.replace("/suspended" as any);
    } else if (
      user &&
      consentOk === false &&
      !isRegistrationInProgress() &&
      !GATE_ALLOWED_ROUTES.has(currentRoute)
    ) {
      // Google sign-ups, accounts created before policies existed, and
      // everyone after a material policy change must (re-)accept first.
      router.replace("/consent" as any);
    } else if (
      user &&
      needsUniversity &&
      !isRegistrationInProgress() &&
      currentRoute !== "choose-university" &&
      !GATE_ALLOWED_ROUTES.has(currentRoute)
    ) {
      // Just signed up: choose a university first.
      router.replace("/choose-university" as any);
    } else if (user && !needsUniversity && currentRoute === "choose-university") {
      router.replace("/home");
    } else if (user && consentOk === true && restricted === false && currentRoute === "consent") {
      router.replace("/home");
    } else if (user && restricted === false && currentRoute === "suspended") {
      router.replace("/home");
    } else if (user && (onAuthRoute || onEntryRoute)) {
      // Authenticated but sitting on login/register (e.g. after a
      // successful login, or reopening the app with a saved session).
      router.replace("/home");
    }
  }, [rootState?.key, initializing, minTimeElapsed, user, segments, consentOk, restricted, needsUniversity]);

  // Keep the splash screen mounted until we know the auth state. This
  // is the "no flickering" requirement: we never briefly render login
  // or home before the redirect above has a chance to run.
  if (initializing || !minTimeElapsed) {
    return (
      <WebFrame>
        <SplashScreen />
        <AlertHost />
      </WebFrame>
    );
  }

  return (
    <WebFrame>
    <ErrorBoundary>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="login" />
        <Stack.Screen name="register" />
        <Stack.Screen name="home" />
        <Stack.Screen name="admin" />
        <Stack.Screen name="account" />
        <Stack.Screen name="events" />
        <Stack.Screen name="cafeteria" />
        <Stack.Screen name="shuttle" />
        <Stack.Screen name="submit-location" />
        <Stack.Screen name="emergency" />
        <Stack.Screen name="campusdirectory" />
        <Stack.Screen name="help-support" />
        <Stack.Screen name="about" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="map" />
        <Stack.Screen name="consent" options={{ gestureEnabled: false }} />
        <Stack.Screen name="choose-university" options={{ gestureEnabled: false }} />
        <Stack.Screen name="suspended" options={{ gestureEnabled: false }} />
        <Stack.Screen name="(tabs)" />
      </Stack>
      {user && segments[0] === "home" ? <InstallPrompt /> : null}
      {user && segments[0] === "home" ? <NotifyPrompt /> : null}
      {/* Every Alert.alert in the app shows here as a styled pop-up. */}
      <AlertHost />
    </ErrorBoundary>
    </WebFrame>
  );
}