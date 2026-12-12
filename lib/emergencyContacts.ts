// lib/emergencyContacts.ts — emergency contact groups.
//
// The live list is stored in Firebase at `emergencyContacts` and edited by
// admins in Admin → Emergency contacts (app/admin-emergency.tsx). The groups
// below are only shown until an admin saves a list there.
export type EmergencyContact = { id: string; name: string; number: string; sub?: string };
export type EmergencyGroup = { category: string; icon: string; contacts: EmergencyContact[] };

export const DEFAULT_EMERGENCY_CONTACTS: EmergencyGroup[] = [
  {
    category: "Fire Service",
    icon: "🔥",
    contacts: [{ id: "fire-service", name: "Fire Service", number: "07086196426" }],
  },
  {
    category: "Medical Centre (UNILAG)",
    icon: "🏥",
    contacts: [
      { id: "medical-1", name: "Medical Centre", number: "08093933356", sub: "Complaints & enquiries" },
      { id: "medical-2", name: "Medical Centre", number: "08054269110", sub: "Complaints & enquiries" },
      { id: "medical-3", name: "Medical Centre", number: "08023210800", sub: "Complaints & enquiries" },
      { id: "medical-4", name: "Medical Centre", number: "08156857433", sub: "Complaints & enquiries" },
    ],
  },
];

/** Turns whatever is stored in Firebase into a clean list of groups. */
export function normaliseGroups(data: any): EmergencyGroup[] {
  const list: any[] = Array.isArray(data) ? data : data && typeof data === "object" ? Object.values(data) : [];
  return list
    .filter((g) => g && typeof g === "object")
    .map((g) => ({
      category: String(g.category || ""),
      icon: String(g.icon || ""),
      contacts: (Array.isArray(g.contacts) ? g.contacts : Object.values(g.contacts || {}))
        .filter((c: any) => c && typeof c === "object")
        .map((c: any) => ({
          id: String(c.id || `c${Math.random().toString(36).slice(2, 9)}`),
          name: String(c.name || ""),
          number: String(c.number || ""),
          ...(c.sub ? { sub: String(c.sub) } : {}),
        })),
    }));
}