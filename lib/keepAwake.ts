// lib/keepAwake.ts
import { Platform } from "react-native";

// Keeps the screen on while navigating (web only; does nothing on native).
export function keepAwake(): () => void {
  if (
    Platform.OS !== "web" ||
    typeof navigator === "undefined" ||
    !(navigator as any).wakeLock
  ) {
    return () => {};
  }

  let lock: any = null;
  let released = false;

  const request = async () => {
    try {
      lock = await (navigator as any).wakeLock.request("screen");
    } catch {}
  };
  // The browser drops the lock when the tab is hidden, so ask again on return.
  const onVisible = () => {
    if (document.visibilityState === "visible" && !released) request();
  };

  document.addEventListener("visibilitychange", onVisible);
  request();

  return () => {
    released = true;
    document.removeEventListener("visibilitychange", onVisible);
    Promise.resolve(lock?.release?.()).catch(() => {});
  };
}