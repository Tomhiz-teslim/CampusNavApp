// lib/webPush.ts — notifications + app-icon number for the website /
// home-screen app (iPhone iOS 16.4+, Android). Does nothing in the Android APK.
import { Platform } from "react-native";
import { auth } from "./firebase";

const isWeb = Platform.OS === "web" && typeof window !== "undefined";
// The APK sends to the live site; the website uses its own address.
const API =
  isWeb && !/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)
    ? "/api/push"
    : "https://campusnav.com.ng/api/push";

export function webPushSupported(): boolean {
  return isWeb && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export function isStandalone(): boolean {
  if (!isWeb) return false;
  try {
    return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true;
  } catch {
    return false;
  }
}

export function notificationPermission(): string {
  return webPushSupported() ? Notification.permission : "unsupported";
}

let swReg: Promise<ServiceWorkerRegistration | null> | null = null;
function registerSW(): Promise<ServiceWorkerRegistration | null> {
  if (!webPushSupported()) return Promise.resolve(null);
  if (!swReg) swReg = navigator.serviceWorker.register("/sw.js").catch(() => null);
  return swReg;
}
if (webPushSupported()) registerSW();

function keyToBytes(base64: string): Uint8Array {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(Array.from(raw).map((c) => c.charCodeAt(0)));
}

async function post(body: any): Promise<any> {
  const u = auth.currentUser;
  if (!u) return null;
  const token = await u.getIdToken();
  const res = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return res.ok ? res.json() : null;
}

async function saveSubscription(reg: ServiceWorkerRegistration): Promise<boolean> {
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { publicKey } = await (await fetch(API)).json();
    if (!publicKey) return false;
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyToBytes(publicKey) as any,
    });
  }
  await post({ action: "subscribe", subscription: sub.toJSON() });
  return true;
}

/** Call straight from a tap: iPhone only lets a web app ask after a tap. */
export async function enableWebPush(): Promise<boolean> {
  if (!webPushSupported()) return false;
  const perm =
    Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (perm !== "granted") return false;
  const reg = await registerSW();
  if (!reg) return false;
  await navigator.serviceWorker.ready;
  return saveSubscription(reg).catch(() => false);
}

/** On app start: if notifications are already allowed, keep this device registered. */
export async function refreshWebPush(): Promise<void> {
  if (!webPushSupported() || Notification.permission !== "granted") return;
  const reg = await registerSW();
  if (!reg) return;
  await navigator.serviceWorker.ready;
  saveSubscription(reg).catch(() => {});
}

export async function disableWebPush(): Promise<void> {
  try {
    await post({ action: "unsubscribe" });
    const reg = await registerSW();
    const sub = await reg?.pushManager.getSubscription();
    await sub?.unsubscribe();
  } catch {}
}

/** Works from the website AND the APK, so friends on the web app get notified. */
export async function sendWebPush(toUid: string, title: string, body: string, kind: "message" | "friend") {
  try {
    await post({ action: "send", toUid, title, body, kind });
  } catch {}
}

/** Admins: notify everyone on the web / home-screen app (e.g. a new event). */
export async function broadcastWebPush(
  title: string,
  body: string,
  url = "/home",
  universityId?: string,
) {
  try {
    return await post({ action: "broadcast", title, body, url, universityId });
  } catch {
    return null;
  }
}

/** The red number on the home-screen icon while the app is open. */
export function setAppBadge(n: number) {
  if (!isWeb) return;
  const nav: any = navigator;
  try {
    if (n > 0) nav.setAppBadge?.(n)?.catch?.(() => {});
    else nav.clearAppBadge?.()?.catch?.(() => {});
  } catch {}
}