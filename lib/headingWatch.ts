// lib/headingWatch.ts
import * as Location from "expo-location";
import { Platform } from "react-native";

type HeadingCb = (h: {
  trueHeading: number;
  magHeading: number;
  accuracy: number;
}) => void;

const KEY = "cn_motion_permission";
// True once compass data is arriving — then there is nothing to ask.
let compassReceiving = false;

/**
 * iPhone Safari only: asks for "Motion & Orientation" access.
 * Call this ONLY from a button the user tapped on purpose (Start navigation),
 * never automatically — so people aren't interrupted every time they tap the
 * map. Does nothing on Android, desktop, the native app, or if the user
 * already said no.
 */
export function requestCompassAccess() {
  if (Platform.OS !== "web" || typeof window === "undefined") return;
  const DOE: any = (window as any).DeviceOrientationEvent;
  if (!DOE || typeof DOE.requestPermission !== "function") return;
  if (compassReceiving) return;
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(KEY);
  } catch {}
  if (saved === "denied") return;
  try {
    DOE.requestPermission()
      .then((res: string) => {
        try {
          window.localStorage.setItem(KEY, res === "granted" ? "granted" : "denied");
        } catch {}
      })
      .catch(() => {});
  } catch {}
}

export async function watchHeading(
  cb: HeadingCb
): Promise<{ remove: () => void }> {
  if (Platform.OS !== "web") {
    return Location.watchHeadingAsync(cb as any);
  }
  if (typeof window === "undefined") return { remove: () => {} };

  const handler = (e: any) => {
    let h: number | null = null;
    if (typeof e.webkitCompassHeading === "number") {
      h = e.webkitCompassHeading; // iPhone Safari
    } else if (e.absolute === true && typeof e.alpha === "number") {
      h = (360 - e.alpha) % 360; // Android Chrome
    }
    if (h == null || isNaN(h)) return;
    compassReceiving = true;
    cb({ trueHeading: h, magHeading: h, accuracy: 0 });
  };

  // Just listen. On iPhone, data only starts after requestCompassAccess()
  // is called from the Start navigation button — no automatic prompts.
  window.addEventListener("deviceorientationabsolute", handler as any, true);
  window.addEventListener("deviceorientation", handler as any, true);

  return {
    remove: () => {
      window.removeEventListener("deviceorientationabsolute", handler as any, true);
      window.removeEventListener("deviceorientation", handler as any, true);
    },
  };
}