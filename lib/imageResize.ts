// lib/imageResize.ts
// Shrinks a picked photo before it is stored as base64 in the database, so
// profile pictures and Lost & Found photos stay small (privacy + data cost:
// every signed-in user downloads public profile photos for friend search).
// Falls back to the picker's own base64 if resizing is unavailable.

import { Platform } from "react-native";

type PickedAsset = { uri: string; base64?: string | null; width?: number };

/**
 * A small copy of a photo (about 5 KB) for the public profile — that's what
 * every user downloads for the map pins, friend lists and suggestions.
 * Returns null if it can't be made.
 */
export async function makeThumb(base64: string, size = 144): Promise<string | null> {
  if (!base64) return null;
  try {
    if (Platform.OS === "web" && typeof document !== "undefined") {
      return await new Promise<string | null>((resolve) => {
        const img = new (window as any).Image();
        img.onload = () => {
          try {
            const scale = Math.min(1, size / Math.max(img.width, img.height));
            const w = Math.max(1, Math.round(img.width * scale));
            const h = Math.max(1, Math.round(img.height * scale));
            const c = document.createElement("canvas");
            c.width = w;
            c.height = h;
            const ctx = c.getContext("2d");
            if (!ctx) return resolve(null);
            ctx.drawImage(img, 0, 0, w, h);
            resolve(c.toDataURL("image/jpeg", 0.7).split(",")[1] || null);
          } catch {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = `data:image/jpeg;base64,${base64}`;
      });
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const IM = require("expo-image-manipulator");
    if (typeof IM?.manipulateAsync === "function") {
      const out = await IM.manipulateAsync(
        `data:image/jpeg;base64,${base64}`,
        [{ resize: { width: size } }],
        { compress: 0.7, format: IM.SaveFormat?.JPEG ?? "jpeg", base64: true },
      );
      return out?.base64 ?? null;
    }
  } catch (e) {
    if (__DEV__) console.log("[imageResize] thumbnail failed", e);
  }
  return null;
}

export async function shrinkToBase64(asset: PickedAsset, maxWidth = 512): Promise<string | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const IM = require("expo-image-manipulator");
    if (typeof IM?.manipulateAsync === "function") {
      const actions = asset.width && asset.width <= maxWidth ? [] : [{ resize: { width: maxWidth } }];
      const out = await IM.manipulateAsync(asset.uri, actions, {
        compress: 0.6,
        format: IM.SaveFormat?.JPEG ?? "jpeg",
        base64: true,
      });
      if (out?.base64) return out.base64;
    }
  } catch (e) {
    if (__DEV__) console.log("[imageResize] falling back to original", e);
  }
  return asset.base64 ?? null;
}