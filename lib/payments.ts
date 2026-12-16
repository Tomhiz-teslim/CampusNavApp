// lib/payments.ts — talks to the CampusNav payment server (api/pay.js on
// Vercel), which talks to Paystack. The price is decided by the server.
import { Platform } from "react-native";
import { auth } from "./firebase";

const SITE = (
  process.env.EXPO_PUBLIC_SITE_URL || "https://campusnav.com.ng"
).replace(/\/$/, "");

function endpoint() {
  // The live website uses its own address (also works on preview links and
  // your own domain). The phone app and local testing use the live site.
  if (Platform.OS === "web" && typeof window !== "undefined") {
    const host = window.location.hostname;
    if (host !== "localhost" && host !== "127.0.0.1") return "/api/pay";
  }
  return `${SITE}/api/pay`;
}

async function call(body: Record<string, any>, withAuth: boolean) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (withAuth) {
    const user = auth.currentUser;
    if (!user) throw new Error("Please sign in again.");
    headers.Authorization = `Bearer ${await user.getIdToken()}`;
  }
  const res = await fetch(endpoint(), {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  let data: any = {};
  try {
    data = await res.json();
  } catch {
    // not JSON
  }
  if (!res.ok) {
    throw new Error(
      data?.error ||
        (res.status === 404
          ? "Online payment isn't live yet. Push the latest code to Vercel first."
          : `Payment error (${res.status}).`),
    );
  }
  return data;
}

/** Creates a Paystack checkout for the owner's listing. When free listings
 *  are switched on (and the account hasn't used its free listing), the server
 *  publishes it straight away and returns { free: true, expiresAt } instead. */
export async function startListingPayment(
  serviceId: string,
): Promise<{ url: string; reference: string; free?: boolean; expiresAt?: number }> {
  return call({ action: "start", serviceId }, true);
}

/** Whether an admin has switched on free listings. */
export async function getListingConfig(): Promise<{ freeListings: boolean; canUseFree: boolean }> {
  try {
    return await call({ action: "config" }, !!auth.currentUser);
  } catch {
    return { freeListings: false, canUseFree: false };
  }
}

/** Admin only: switch free listings on or off. */
export async function setFreeListings(enabled: boolean): Promise<{ freeListings: boolean }> {
  return call({ action: "setFree", enabled }, true);
}

export type PaymentCheck = {
  status: "success" | "pending" | "failed" | "abandoned" | "mismatch" | string;
  serviceId?: string;
  expiresAt?: number | null;
};

/** Asks the server (which asks Paystack) whether a payment went through. */
export async function checkPayment(reference: string): Promise<PaymentCheck> {
  return call({ action: "verify", reference }, false);
}

export const PAYMENT_RETURN_URL = `${SITE}/payment-complete`;
