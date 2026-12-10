// lib/headingWatch.ts
import * as Location from "expo-location";
import { Platform } from "react-native";

type HeadingCb = (h: {
  trueHeading: number;
  magHeading: number;
  accuracy: number;
}) => void;

export async function watchHeading(
  cb: HeadingCb
): Promise<{ remove: () => void }> {
  if (Platform.OS !== "web") {
    return Location.watchHeadingAsync(cb as any);
  }
  if (typeof window === "undefined") return { remove: () => {} };

  // Becomes true as soon as compass data arrives — then there's nothing to ask.
  let receiving = false;
  const handler = (e: any) => {
    let h: number | null = null;
    if (typeof e.webkitCompassHeading === "number") {
      h = e.webkitCompassHeading; // iPhone Safari
    } else if (e.absolute === true && typeof e.alpha === "number") {
      h = (360 - e.alpha) % 360; // Android Chrome
    }
    if (h == null || isNaN(h)) return;
    receiving = true;
    cb({ trueHeading: h, magHeading: h, accuracy: 0 });
  };

  window.addEventListener("deviceorientationabsolute", handler as any, true);
  window.addEventListener("deviceorientation", handler as any, true);

  // iPhone only sends compass data after the user allows "Motion & Orientation"
  // from a tap. We remember their answer on this device:
  //  • never answered → ask once, on their first tap
  //  • allowed        → re-enable silently on the first tap (no new prompt)
  //  • declined       → never ask again
  const DOE: any = (window as any).DeviceOrientationEvent;
  const KEY = "cn_motion_permission";
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(KEY);
  } catch {}
  const ask = () => {
    // Already allowed and working: never show the prompt again.
    if (receiving) return;
    try {
      DOE.requestPermission()
        .then((res: string) => {
          try {
            window.localStorage.setItem(KEY, res === "granted" ? "granted" : "denied");
          } catch {}
        })
        .catch(() => {});
    } catch {}
  };
  const needsPermission = DOE && typeof DOE.requestPermission === "function";
  if (needsPermission && saved !== "denied") {
    window.addEventListener("click", ask, { once: true });
    window.addEventListener("touchend", ask, { once: true });
  }

  return {
    remove: () => {
      window.removeEventListener("deviceorientationabsolute", handler as any, true);
      window.removeEventListener("deviceorientation", handler as any, true);
      window.removeEventListener("click", ask);
      window.removeEventListener("touchend", ask);
    },
  };
}