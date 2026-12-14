// lib/legal.ts
// ─────────────────────────────────────────────────────────────────────────────
// Single source of truth for CampusNav's legal configuration: policy versions,
// company / contact details and helpers to record a user's acceptance.
//
// ⚠️  Values wrapped in [SQUARE BRACKETS] are PLACEHOLDERS. They must be
//     supplied by Even Tech (and reviewed by a Nigerian lawyer) before public
//     launch. Search the project for "[TO BE PROVIDED" to find every one.
// ─────────────────────────────────────────────────────────────────────────────
import { Platform } from "react-native";
import { push, ref, set, update } from "firebase/database";
import { database } from "./firebase";

// ── Policy versions ─────────────────────────────────────────────────────────
// Bump a version ONLY when the document changes materially. Every signed-in
// user whose recorded version differs is sent to the consent screen and must
// accept again before continuing (see app/_layout.tsx and app/consent.tsx).
export const POLICY_VERSIONS = {
  terms: "2026-12-12",
  privacy: "2026-12-12",
  community: "2026-12-09",
  serviceProvider: "2026-12-12b",
} as const;

// Date shown as "Last updated" on every policy page.
export const POLICY_EFFECTIVE_DATE = "[TO BE PROVIDED: effective date, e.g. 1 February 2027]";

// ── Company & contact details ───────────────────────────────────────────────
// Configure with EXPO_PUBLIC_* environment variables (see .env.example).
// The fallbacks below are the contact details already used in the app before
// this update. Replace them with dedicated business addresses before launch.
const env = (k: string) => (process.env as any)[k] as string | undefined;

export const COMPANY = {
  name: "Even Tech",
  product: "CampusNav",
  // Legal status of Even Tech (registered business name, company, etc.)
  legalStatus: env("EXPO_PUBLIC_COMPANY_LEGAL_STATUS") || "[TO BE PROVIDED: CAC registration status / number]",
  address: env("EXPO_PUBLIC_COMPANY_ADDRESS") || "[TO BE PROVIDED: registered business address in Nigeria]",
};

export const CONTACT = {
  // General / technical support
  supportEmail: env("EXPO_PUBLIC_SUPPORT_EMAIL") || "support@campusnav.com.ng",
  // Privacy requests (access, correction, deletion, complaints)
  privacyEmail:
    env("EXPO_PUBLIC_PRIVACY_EMAIL") || env("EXPO_PUBLIC_SUPPORT_EMAIL") || "support@campusnav.com.ng",
  // Copyright / intellectual-property notices
  copyrightEmail:
    env("EXPO_PUBLIC_COPYRIGHT_EMAIL") || env("EXPO_PUBLIC_SUPPORT_EMAIL") || "support@campusnav.com.ng",
  // International format without "+", used for wa.me links
  whatsapp: env("EXPO_PUBLIC_SUPPORT_WHATSAPP") || "2347040377888",
  // Data Protection Officer (NDPA 2023 – see lawyer-review notes)
  dpoName: env("EXPO_PUBLIC_DPO_NAME") || "[TO BE PROVIDED: Data Protection Officer name]",
};

// True while the default personal fallback address is still in use. Shown as a
// warning in the admin moderation dashboard so it isn't forgotten.
export const USING_FALLBACK_CONTACT = !env("EXPO_PUBLIC_SUPPORT_EMAIL");

export const UNILAG_DISCLAIMER =
  "CampusNav is an independent student-focused technology platform developed by Even Tech. It is not an official application, website or service of the University of Lagos (UNILAG), and it is not owned, operated, endorsed or officially affiliated with the University of Lagos.";

export const UNILAG_DISCLAIMER_SHORT =
  "Independent app by Even Tech. Not an official University of Lagos service.";

export const NAV_DISCLAIMER_SHORT =
  "Routes and GPS can be inaccurate. Use your own judgement, follow university security instructions, and never rely on CampusNav in an emergency.";

// ── Consent records ─────────────────────────────────────────────────────────
export type ConsentRecord = {
  termsVersion: string;
  privacyVersion: string;
  communityVersion: string;
  acceptedAt: number;
  platform: string;
  ageConfirmed: boolean;
};

// Versions are dates (YYYY-MM-DD), so the later one sorts higher as text.
function newest(a: string, b: string): string {
  return a >= b ? a : b;
}

export function currentConsent(ageConfirmed: boolean): ConsentRecord {
  return {
    // Never save an older version than the one the gate requires,
    // otherwise the user is sent back to the consent screen every time.
    termsVersion: newest(POLICY_VERSIONS.terms, REQUIRED_CONSENT.terms),
    privacyVersion: newest(POLICY_VERSIONS.privacy, REQUIRED_CONSENT.privacy),
    communityVersion: POLICY_VERSIONS.community,
    acceptedAt: Date.now(),
    platform: Platform.OS,
    ageConfirmed,
  };
}

/**
 * Oldest Terms / Privacy versions a user must have accepted.
 * Bump these ONLY for important (material) changes — users who accepted an
 * older version are then asked to accept again, once. Small wording fixes can
 * change POLICY_VERSIONS without touching these, so nobody is re-asked.
 */
export const REQUIRED_CONSENT = {
  terms: "2026-12-12",
  privacy: "2026-12-12",
} as const;

/**
 * True when the user has accepted the current required versions. They are not
 * asked again every time they open the app or log in — only after a material
 * policy update (see REQUIRED_CONSENT above).
 */
export function consentIsCurrent(c: any): boolean {
  if (!c) return false;
  const terms = typeof c.termsVersion === "string" ? c.termsVersion : "";
  const privacy = typeof c.privacyVersion === "string" ? c.privacyVersion : "";
  // Versions are dates (YYYY-MM-DD, optionally with a letter), so they sort as text.
  return terms >= REQUIRED_CONSENT.terms && privacy >= REQUIRED_CONSENT.privacy;
}

/**
 * Records acceptance on the user's profile (current state) and appends an
 * entry to consentLog/{uid} (append-only audit trail; rules forbid edits).
 */
export async function recordConsent(uid: string, ageConfirmed: boolean) {
  const record = currentConsent(ageConfirmed);
  await update(ref(database, `users/${uid}`), { consents: record });
  await set(push(ref(database, `consentLog/${uid}`)), { ...record, type: "platform" });
  return record;
}

/** Records acceptance of the Service Provider Agreement (marketplace). */
export async function recordProviderAgreement(uid: string) {
  const entry = {
    serviceProviderVersion: POLICY_VERSIONS.serviceProvider,
    acceptedAt: Date.now(),
    platform: Platform.OS,
  };
  await update(ref(database, `users/${uid}/consents`), {
    serviceProviderVersion: entry.serviceProviderVersion,
    serviceProviderAcceptedAt: entry.acceptedAt,
  });
  await set(push(ref(database, `consentLog/${uid}`)), { ...entry, type: "serviceProvider" });
  return entry;
}

// ── Registration in progress ────────────────────────────────────────────────
// Between createUserWithEmailAndPassword() and the consent record being
// written, Firebase already reports the user as signed in. This flag stops
// the root layout from bouncing a brand-new user to the consent screen
// during those few hundred milliseconds.
let registering = false;
export function setRegistrationInProgress(v: boolean) {
  registering = v;
}
export function isRegistrationInProgress() {
  return registering;
}