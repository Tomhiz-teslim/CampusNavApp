// lib/campusAdmin.ts — ambassadors (campus admins) and the activity log.
//
// campusAdmins/{uid} = { universityId, name, permissions, addedAt, addedBy }
//   Only the main admin (users/{uid}/role === "admin") can add, change or
//   remove these. An ambassador can read only their own record.
// adminLog/{id} = { uid, name, universityId, action, target, at }
//   Every change an ambassador makes. Only the main admin can read it.
import { onValue, push, ref, remove, set } from "firebase/database";
import { useEffect, useState } from "react";
import { auth, database } from "./firebase";
import type { UniversityId } from "./universities";

export type CampusPermission = "events" | "places" | "lostfound" | "reports";

export const CAMPUS_PERMISSIONS: {
  key: CampusPermission;
  label: string;
  sub: string;
}[] = [
  { key: "events", label: "Events", sub: "Add, edit and delete their school's events" },
  { key: "places", label: "Places", sub: "Approve suggestions and add places" },
  { key: "lostfound", label: "Lost & Found", sub: "Remove spam or wrong posts" },
  { key: "reports", label: "Reports", sub: "See and dismiss reports (no bans)" },
];

export type CampusAdmin = {
  universityId: UniversityId;
  name: string;
  permissions: Partial<Record<CampusPermission, boolean>>;
  addedAt: number;
  addedBy: string;
};

export type AdminLogEntry = {
  id: string;
  uid: string;
  name: string;
  universityId: UniversityId;
  action: string;
  target?: string;
  at: number;
};

/** The signed-in user's campus-admin record, if they are an ambassador. */
export function useMyCampusAdmin(): { record: CampusAdmin | null; loaded: boolean } {
  const [state, setState] = useState<{ record: CampusAdmin | null; loaded: boolean }>({
    record: null,
    loaded: false,
  });
  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) {
      setState({ record: null, loaded: true });
      return;
    }
    return onValue(
      ref(database, `campusAdmins/${uid}`),
      (snap) => setState({ record: snap.val(), loaded: true }),
      () => setState({ record: null, loaded: true }),
    );
  }, []);
  return state;
}

/** Main admin: make someone an ambassador, or change their school or permissions. */
export async function saveCampusAdmin(
  uid: string,
  data: Omit<CampusAdmin, "addedAt" | "addedBy"> & { addedAt?: number },
) {
  const permissions: Record<string, boolean> = {};
  for (const p of CAMPUS_PERMISSIONS) {
    if (data.permissions[p.key]) permissions[p.key] = true;
  }
  await set(ref(database, `campusAdmins/${uid}`), {
    universityId: data.universityId,
    name: data.name.slice(0, 100),
    permissions,
    addedAt: data.addedAt || Date.now(),
    addedBy: auth.currentUser?.uid || "",
  });
}

/** Main admin: stop someone being an ambassador. */
export async function removeCampusAdmin(uid: string) {
  await remove(ref(database, `campusAdmins/${uid}`));
}

/** Records an action in the activity log (failures never block the action). */
export async function logAdminAction(entry: {
  name: string;
  universityId: UniversityId;
  action: string;
  target?: string;
}) {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  try {
    await set(push(ref(database, "adminLog")), {
      uid,
      name: entry.name.slice(0, 100),
      universityId: entry.universityId,
      action: entry.action.slice(0, 120),
      target: (entry.target || "").slice(0, 200),
      at: Date.now(),
    });
  } catch {}
}