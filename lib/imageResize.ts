// lib/imageResize.ts
// Shrinks a picked photo before it is stored as base64 in the database, so
// profile pictures and Lost & Found photos stay small (privacy + data cost:
// every signed-in user downloads public profile photos for friend search).
// Falls back to the picker's own base64 if resizing is unavailable.

type PickedAsset = { uri: string; base64?: string | null; width?: number };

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