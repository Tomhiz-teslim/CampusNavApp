// lib/moderation.ts
// ─────────────────────────────────────────────────────────────────────────────
// User-safety helpers shared by the web and Android apps: reporting, blocking,
// and the administrator actions used by app/moderation.tsx.
//
// Every write here is ALSO enforced by database.rules.json — hiding a button
// is never the only protection.
// ─────────────────────────────────────────────────────────────────────────────
import { Platform } from "react-native";
import { get, push, ref, remove, set, update } from "firebase/database";
import { auth, database } from "./firebase";
import { currentUniversityId } from "./myUniversity";
import { LIVE_LOCATIONS } from "./privacy";

// ── Types ───────────────────────────────────────────────────────────────────
export type ReportTargetType =
  | "user"
  | "message"
  | "service"
  | "lostfound"
  | "event"
  | "location"
  | "content";

export type ReportStatus = "open" | "actioned" | "dismissed";

export type Report = {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  targetUserId?: string | null;
  targetName?: string | null;
  reason: string;
  description?: string;
  contentPreview?: string | null;
  contentPath?: string | null;
  reporterId: string;
  createdAt: number;
  status: ReportStatus;
  platform?: string;
  resolvedAt?: number;
  resolvedBy?: string;
  resolutionNote?: string;
  legacy?: boolean;
};

// Reasons offered per kind of report (first match wins in the UI).
export const REPORT_REASONS: Record<ReportTargetType, string[]> = {
  user: [
    "Harassment or bullying",
    "Threats or violence",
    "Sexual harassment",
    "Impersonation / fake account",
    "Scam or fraud",
    "Hate-based abuse",
    "Sharing my private information",
    "Spam",
    "Something else",
  ],
  message: [
    "Harassment or bullying",
    "Threats or violence",
    "Sexual or inappropriate content",
    "Hate-based abuse",
    "Scam or fraud",
    "Spam",
    "Something else",
  ],
  service: [
    "Scam or fraud",
    "Fake or misleading listing",
    "Prohibited service",
    "Inappropriate content or images",
    "Copyright / uses someone else's photos",
    "Business no longer exists",
    "Something else",
  ],
  lostfound: [
    "Fake or misleading post",
    "Scam or fraud",
    "Inappropriate content or images",
    "Shares someone's private information",
    "Something else",
  ],
  event: [
    "Misleading or fake event",
    "Wrong date, time or place",
    "Inappropriate content or images",
    "Something else",
  ],
  location: [
    "Wrong position on the map",
    "Wrong name or details",
    "Place has closed or moved",
    "Restricted or unsafe area",
    "Something else",
  ],
  content: ["Inappropriate content", "Copyright infringement", "Something else"],
};

// ── Restrictions (suspend / ban) ────────────────────────────────────────────
export type UserStatus = {
  type: "suspended" | "banned";
  until?: number | null;
  reason?: string;
  by?: string;
  at?: number;
};

/** Mirrors the NOT_RESTRICTED check in database.rules.json. */
export function isRestricted(s: UserStatus | null | undefined): boolean {
  if (!s) return false;
  if (s.type === "banned") return true;
  return typeof s.until !== "number" || s.until > Date.now();
}

// ── Reporting ───────────────────────────────────────────────────────────────
export async function submitReport(input: {
  targetType: ReportTargetType;
  targetId: string;
  targetUserId?: string | null;
  targetName?: string | null;
  reason: string;
  description?: string;
  contentPreview?: string | null;
  contentPath?: string | null;
}) {
  const me = auth.currentUser;
  if (!me) throw new Error("Please sign in to send a report.");
  const r = push(ref(database, "reports"));
  await set(r, {
    targetType: input.targetType,
    targetId: String(input.targetId),
    targetUserId: input.targetUserId ?? null,
    targetName: (input.targetName ?? "").slice(0, 120) || null,
    reason: input.reason.slice(0, 120),
    description: (input.description ?? "").trim().slice(0, 1000),
    contentPreview: input.contentPreview ? String(input.contentPreview).slice(0, 500) : null,
    contentPath: input.contentPath ?? null,
    reporterId: me.uid,
    createdAt: Date.now(),
    status: "open",
    platform: Platform.OS,
    // So the reporter's school's ambassador can see it.
    universityId: currentUniversityId(),
  });
  return r.key;
}

// ── Blocking (moved here so chat, friends and the map share one version) ───
export async function blockUser(me: string, uid: string, name: string) {
  await update(ref(database), {
    [`blocks/${me}/${uid}`]: { name: name || "", blockedAt: Date.now() },
    [`blockedBy/${uid}/${me}`]: true,
    [`friends/${me}/${uid}`]: null,
    [`friends/${uid}/${me}`]: null,
    [`friendRequests/${me}/${uid}`]: null,
    [`friendRequests/${uid}/${me}`]: null,
  });
}

export async function unblockUser(me: string, uid: string) {
  await update(ref(database), {
    [`blocks/${me}/${uid}`]: null,
    [`blockedBy/${uid}/${me}`]: null,
  });
}

// ── Administrator actions (rules allow these only for role === "admin") ─────
async function logAction(entry: Record<string, any>) {
  const me = auth.currentUser?.uid ?? "unknown";
  await set(push(ref(database, "moderationLog")), {
    ...entry,
    adminId: me,
    at: Date.now(),
  });
}

export async function resolveReport(
  report: Report,
  status: Exclude<ReportStatus, "open">,
  note = "",
) {
  const me = auth.currentUser?.uid ?? "unknown";
  if (!report.legacy) {
    await update(ref(database, `reports/${report.id}`), {
      status,
      resolvedAt: Date.now(),
      resolvedBy: me,
      resolutionNote: note.slice(0, 500),
    });
  } else {
    // Legacy listing reports (reports/{serviceId}/{uid}) – mark resolved in place
    await update(ref(database, `legacyReportStatus/${report.id}`), { status, at: Date.now() });
  }
  await logAction({
    action: status === "dismissed" ? "dismiss_report" : "action_report",
    reportId: report.id,
    targetType: report.targetType,
    targetId: report.targetId,
    targetUserId: report.targetUserId ?? null,
    note: note.slice(0, 500),
  });
}

/** Path of the content a report points to, if it can be removed. */
export function removablePath(r: Report): string | null {
  if (r.contentPath) return r.contentPath;
  switch (r.targetType) {
    case "service":
      return `services/${r.targetId}`;
    case "lostfound":
      return `lostFoundItems/${r.targetId}`;
    case "event":
      return `events/${r.targetId}`;
    default:
      return null;
  }
}

export async function removeReportedContent(r: Report, note = "") {
  const path = removablePath(r);
  if (!path) throw new Error("This report doesn't point at removable content.");
  if (r.targetType === "message") {
    // Keep the message shell so the conversation still makes sense.
    await update(ref(database, path), {
      deleted: true,
      text: "",
      replyTo: null,
      reactions: null,
      pinned: null,
      removedByModerator: true,
    });
  } else {
    await remove(ref(database, path));
  }
  await logAction({ action: "remove_content", reportId: r.id, path, note: note.slice(0, 500) });
  await resolveReport(r, "actioned", note || "Content removed");
}

export async function restrictUser(
  uid: string,
  type: "suspended" | "banned",
  reason: string,
  days?: number,
) {
  const me = auth.currentUser?.uid ?? "unknown";
  const status: UserStatus = {
    type,
    until: type === "suspended" ? Date.now() + (days ?? 7) * 86400000 : null,
    reason: reason.slice(0, 300),
    by: me,
    at: Date.now(),
  };
  await set(ref(database, `userStatus/${uid}`), status);
  // Restricted users stop sharing location immediately and their listings are hidden.
  await remove(ref(database, `${LIVE_LOCATIONS}/${uid}`)).catch(() => {});
  try {
    const svc = (await get(ref(database, "services"))).val() || {};
    const updates: Record<string, any> = {};
    Object.entries(svc).forEach(([id, v]: any) => {
      if (v?.userId === uid) updates[`services/${id}/active`] = false;
    });
    if (Object.keys(updates).length) await update(ref(database), updates);
  } catch {}
  await logAction({ action: type === "banned" ? "ban_user" : "suspend_user", targetUserId: uid, days: days ?? null, reason });
}

export async function liftRestriction(uid: string, note = "") {
  await remove(ref(database, `userStatus/${uid}`));
  await logAction({ action: "lift_restriction", targetUserId: uid, note });
}