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

  const handler = (e: any) => {
    let h: number | null = null;
    if (typeof e.webkitCompassHeading === "number") {
      h = e.webkitCompassHeading; // iPhone Safari
    } else if (e.absolute === true && typeof e.alpha === "number") {
      h = (360 - e.alpha) % 360; // Android Chrome
    }
    if (h == null || isNaN(h)) return;
    cb({ trueHeading: h, magHeading: h, accuracy: 0 });
  };

  window.addEventListener("deviceorientationabsolute", handler as any, true);
  window.addEventListener("deviceorientation", handler as any, true);

  // iPhone only sends compass data after the user allows it from a tap.
  const DOE: any = (window as any).DeviceOrientationEvent;
  const ask = () => {
    try {
      DOE.requestPermission().catch(() => {});
    } catch {}
  };
  const needsPermission = DOE && typeof DOE.requestPermission === "function";
  if (needsPermission) window.addEventListener("click", ask, { once: true });

  return {
    remove: () => {
      window.removeEventListener("deviceorientationabsolute", handler as any, true);
      window.removeEventListener("deviceorientation", handler as any, true);
      window.removeEventListener("click", ask);
    },
  };
}