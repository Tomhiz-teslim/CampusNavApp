// lib/email.ts — asks the CampusNav server (api/send-email.js on Vercel) to
// email every user who has email updates switched on. Admins only: the
// server checks the signed-in account's role before sending anything.
import { Platform } from "react-native";
import { auth } from "./firebase";

const SITE = (
  process.env.EXPO_PUBLIC_SITE_URL || "https://campusnav.com.ng"
).replace(/\/$/, "");

function endpoint() {
  // On the live website use the same address the page came from (works on
  // preview links and your own domain too). The phone app and local testing
  // call the live site.
  if (Platform.OS === "web" && typeof window !== "undefined") {
    const host = window.location.hostname;
    if (host !== "localhost" && host !== "127.0.0.1") return "/api/send-email";
  }
  return `${SITE}/api/send-email`;
}

export type EmailResult = { sent: number; total: number; remaining: number };

export async function emailAllUsers(opts: {
  subject: string;
  message: string;
  /** Page the button in the email opens, e.g. "/events". */
  path?: string;
  buttonText?: string;
  /** Only email students of this university (all users if left out). */
  universityId?: string;
}): Promise<EmailResult> {
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in again.");
  const token = await user.getIdToken();
  const res = await fetch(endpoint(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(opts),
  });
  let data: any = {};
  try {
    data = await res.json();
  } catch {
    // Not JSON — usually means the server part isn't deployed yet.
  }
  if (!res.ok) {
    throw new Error(
      data?.error ||
        (res.status === 404
          ? "The email sender isn't live yet. Push the latest code to Vercel first."
          : `Email failed (error ${res.status}).`),
    );
  }
  return data as EmailResult;
}

/** One-line summary for an alert after sending. */
export function describeEmailResult(r: EmailResult) {
  const base = `Sent to ${r.sent} user${r.sent === 1 ? "" : "s"}.`;
  return r.remaining > 0
    ? `${base} ${r.remaining} more will need sending tomorrow (Gmail's daily limit).`
    : base;
}
