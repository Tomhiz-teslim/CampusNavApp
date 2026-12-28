// lib/placeOverrides.ts — admin edits to the built-in campus places.
//
// The ~90 built-in places live in lib/campusData.ts (BUILDINGS), so they
// ship inside the app. To let an admin change them without a new release,
// edits are stored in the database at placeOverrides/{buildingId} and merged
// over the built-in list at runtime. Only admins can write there
// (database.rules.json); everyone can read it.
//
//   name, description, category, latitude, longitude  → replace the original
//   hidden: true                                       → removes the place
//   (no entry)                                         → original unchanged
import { onValue, ref, remove, set } from "firebase/database";
import { useEffect, useMemo, useState } from "react";
import { builtInPlaces, Place } from "./campuses";
import { useCampusPlaces } from "./campusLive";
import { auth, database } from "./firebase";
import { DEFAULT_UNIVERSITY_ID, UniversityId } from "./universities";

export type Building = Place;

export type PlaceOverride = {
  name?: string;
  description?: string;
  category?: string;
  latitude?: number;
  longitude?: number;
  hidden?: boolean;
  updatedAt?: number;
  updatedBy?: string;
};

export const PLACE_CATEGORIES = [
  "faculty",
  "hostel",
  "admin",
  "food",
  "library",
  "medical",
  "sport",
] as const;

// One shared database listener for every screen that needs the list.
let current: Record<string, PlaceOverride> = {};
const subscribers = new Set<(o: Record<string, PlaceOverride>) => void>();
let stopListening: (() => void) | null = null;

function subscribe(fn: (o: Record<string, PlaceOverride>) => void) {
  subscribers.add(fn);
  fn(current);
  if (!stopListening) {
    stopListening = onValue(
      ref(database, "placeOverrides"),
      (snap) => {
        current = snap.val() || {};
        subscribers.forEach((s) => s(current));
      },
      () => {
        // Offline or rules not deployed yet: keep the built-in list.
      },
    );
  }
  return () => {
    subscribers.delete(fn);
    if (subscribers.size === 0 && stopListening) {
      stopListening();
      stopListening = null;
    }
  };
}

/** Raw overrides keyed by building id (admin screen). */
export function usePlaceOverrides(): Record<string, PlaceOverride> {
  const [o, setO] = useState<Record<string, PlaceOverride>>(current);
  useEffect(() => subscribe(setO), []);
  return o;
}

/** Built-in places with admin edits applied and hidden places removed. */
export function applyOverrides(
  list: Building[],
  overrides: Record<string, PlaceOverride>,
  includeHidden = false,
): Building[] {
  return list
    .map((b) => {
      const o = overrides[String(b.id)];
      if (!o) return b;
      return {
        ...b,
        name: o.name ?? b.name,
        description: o.description ?? b.description,
        category: o.category ?? b.category,
        latitude: typeof o.latitude === "number" ? o.latitude : b.latitude,
        longitude: typeof o.longitude === "number" ? o.longitude : b.longitude,
      };
    })
    .filter((b) => includeHidden || !overrides[String(b.id)]?.hidden);
}

/** Drop-in replacement for BUILDINGS inside components: one university's
 *  built-in places (UNILAG if none given) with admin edits applied. */
export function useBuildings(
  universityId: UniversityId = DEFAULT_UNIVERSITY_ID,
): Building[] {
  const overrides = usePlaceOverrides();
  // Places published in the Map Builder for this university.
  const published = useCampusPlaces(universityId);
  return useMemo(
    () => applyOverrides([...builtInPlaces(universityId), ...published], overrides),
    [universityId, published, overrides],
  );
}

export async function savePlaceOverride(id: number | string, data: PlaceOverride) {
  await set(ref(database, `placeOverrides/${id}`), {
    ...data,
    updatedAt: Date.now(),
    updatedBy: auth.currentUser?.uid ?? null,
  });
}

/** Removes the admin's edit, so the place goes back to the original. */
export async function resetPlaceOverride(id: number | string) {
  await remove(ref(database, `placeOverrides/${id}`));
}