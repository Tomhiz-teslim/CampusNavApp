import { Platform } from "react-native";

const CLOUD_NAME = "gmrrkmhq";
const UPLOAD_PRESET = "campusnav_services";

/**
 * Uploads a picked photo to Cloudinary and returns its web address.
 * Phones send the file by its local path; web browsers must send the actual
 * file data (the phone-style form silently fails on the website).
 */
export async function uploadImage(uri: string): Promise<string> {
  const form = new FormData();
  if (Platform.OS === "web") {
    // On the web the picker gives a blob: or data: address — turn it into a file.
    const blob = await (await fetch(uri)).blob();
    const ext = (blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
    form.append("file", blob, `service_${Date.now()}.${ext}`);
  } else {
    form.append("file", { uri, type: "image/jpeg", name: `service_${Date.now()}.jpg` } as any);
  }
  form.append("upload_preset", UPLOAD_PRESET);

  let res: Response;
  try {
    res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, {
      method: "POST",
      body: form,
    });
  } catch {
    throw new Error("No connection. Check your internet and try again.");
  }
  const json = await res.json().catch(() => ({}) as any);
  if (!res.ok || !json.secure_url) {
    throw new Error(json?.error?.message ?? `Upload failed (error ${res.status}).`);
  }
  return json.secure_url as string;
}