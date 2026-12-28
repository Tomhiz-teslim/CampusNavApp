// lib/universities.ts — every university CampusNav supports, in one place.
//
// To add a university later: add one entry to UNIVERSITIES below (and, once
// it has places, a places file in lib/campuses/).
//
// Map centres for the new universities come from each university's Wikipedia
// page (Dec 2026). They are only where the map opens, not place pins, and are
// marked `centreChecked: false` until confirmed in the Map Builder.

import { CAMPUS_BOUNDS } from "./campusData";

export type UniversityId =
  | "unilag"
  | "ui"
  | "oau"
  | "unilorin"
  | "uniben"
  | "babcock"
  | "oou";

/** How much of the campus is mapped. Shown to students as a badge. */
export type Coverage =
  | "available" // fully usable
  | "limited" // usable, but many places still missing
  | "mapping" // mapping in progress: waitlist only
  | "coming_soon"; // listed, nothing yet

export type LatLng = { latitude: number; longitude: number };

export type Bounds = {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
};

export type Campus = {
  id: string; // stable, e.g. "unilag-akoka"
  name: string; // e.g. "Akoka (main campus)"
  town: string;
  centre: LatLng;
  /** Exact centre confirmed? false = approximate, check in the Map Builder. */
  centreChecked: boolean;
  /** Campus box for "are you on campus?" checks. null = not drawn yet. */
  bounds: Bounds | null;
  /** Exact campus outline as [latitude, longitude] points (from the Map
   *  Builder). When set, it's used instead of the box. */
  outline?: [number, number][] | null;
};

export type University = {
  id: UniversityId;
  name: string;
  shortName: string;
  state: string;
  coverage: Coverage;
  campuses: Campus[]; // the first one is the main campus
};

export const DEFAULT_UNIVERSITY_ID: UniversityId = "unilag";

export const UNIVERSITIES: University[] = [
  {
    id: "unilag",
    name: "University of Lagos",
    shortName: "UNILAG",
    state: "Lagos",
    coverage: "available",
    campuses: [
      {
        id: "unilag-akoka",
        name: "Akoka (main campus)",
        town: "Akoka, Lagos",
        centre: { latitude: 6.517, longitude: 3.393 },
        centreChecked: true,
        bounds: CAMPUS_BOUNDS,
      },
    ],
  },
  {
    id: "ui",
    name: "University of Ibadan",
    shortName: "UI",
    state: "Oyo",
    coverage: "mapping",
    campuses: [
      {
        id: "ui-main",
        name: "Main campus",
        town: "Ibadan",
        centre: { latitude: 7.44167, longitude: 3.9 },
        centreChecked: false,
        bounds: null,
      },
    ],
  },
  {
    id: "oau",
    name: "Obafemi Awolowo University",
    shortName: "OAU",
    state: "Osun",
    coverage: "mapping",
    campuses: [
      {
        id: "oau-main",
        name: "Main campus",
        town: "Ile-Ife",
        centre: { latitude: 7.51833, longitude: 4.52278 },
        centreChecked: false,
        bounds: null,
      },
    ],
  },
  {
    id: "unilorin",
    name: "University of Ilorin",
    shortName: "UNILORIN",
    state: "Kwara",
    coverage: "mapping",
    campuses: [
      {
        id: "unilorin-main",
        name: "Main campus",
        town: "Ilorin",
        centre: { latitude: 8.482, longitude: 4.6716 },
        centreChecked: false,
        bounds: null,
      },
    ],
  },
  {
    id: "uniben",
    name: "University of Benin",
    shortName: "UNIBEN",
    state: "Edo",
    coverage: "mapping",
    campuses: [
      {
        id: "uniben-main",
        name: "Main campus",
        town: "Benin City",
        // Wikipedia's point for the university as a whole; it may not be the
        // Ugbowo campus. Must be checked before launch.
        centre: { latitude: 6.3337, longitude: 5.60015 },
        centreChecked: false,
        bounds: null,
      },
    ],
  },
  {
    id: "babcock",
    name: "Babcock University",
    shortName: "Babcock",
    state: "Ogun",
    coverage: "mapping",
    campuses: [
      {
        id: "babcock-main",
        name: "Main campus",
        town: "Ilishan-Remo",
        centre: { latitude: 6.894, longitude: 3.7187 },
        centreChecked: false,
        bounds: null,
      },
    ],
  },
  {
    id: "oou",
    name: "Olabisi Onabanjo University",
    shortName: "OOU",
    state: "Ogun",
    coverage: "mapping",
    campuses: [
      // Other campuses (Ibogun, Aiyetoro, Shagamu) are added once their
      // locations are confirmed.
      {
        id: "oou-main",
        name: "Ago-Iwoye (main campus)",
        town: "Ago-Iwoye",
        centre: { latitude: 6.9225, longitude: 3.87139 },
        centreChecked: false,
        bounds: null,
      },
    ],
  },
];

/** Names older accounts may have saved in users/{uid}/university. */
const LEGACY_NAMES: Record<string, UniversityId> = {
  "university of lagos": "unilag",
  unilag: "unilag",
};

/** The university for an ID, falling back to UNILAG. */
export function getUniversity(id?: string | null): University {
  return (
    UNIVERSITIES.find((u) => u.id === id) ||
    UNIVERSITIES.find((u) => u.id === DEFAULT_UNIVERSITY_ID)!
  );
}

/**
 * Works out a user's university from their profile (users/{uid}).
 * New accounts have `universityId`. Older ones have the name in `university`,
 * or nothing at all: both mean UNILAG, so no existing user has to do anything.
 */
export function universityIdFromProfile(profile: any): UniversityId {
  const id = profile?.universityId;
  if (id && UNIVERSITIES.some((u) => u.id === id)) return id;
  const legacy = String(profile?.university || "").trim().toLowerCase();
  if (legacy && LEGACY_NAMES[legacy]) return LEGACY_NAMES[legacy];
  return DEFAULT_UNIVERSITY_ID;
}

/** A campus of a university (the main campus if none or unknown). */
export function getCampus(uni: University, campusId?: string | null): Campus {
  return uni.campuses.find((c) => c.id === campusId) || uni.campuses[0];
}

/** Rough "on campus" radius used while a campus has no drawn box yet. */
const DEFAULT_CAMPUS_RADIUS_M = 2500;

/** True if [lat, lng] is inside a polygon of [lat, lng] points. */
function insidePolygon(lat: number, lng: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i];
    const [yj, xj] = poly[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/** True if a point is on the campus (its outline, box, or near its centre). */
export function isOnCampus(campus: Campus, lat: number, lng: number): boolean {
  if (campus.outline && campus.outline.length >= 3) {
    return insidePolygon(lat, lng, campus.outline);
  }
  const b = campus.bounds;
  if (b) {
    return lat > b.minLat && lat < b.maxLat && lng > b.minLng && lng < b.maxLng;
  }
  const dLat = (lat - campus.centre.latitude) * 111_000;
  const dLng =
    (lng - campus.centre.longitude) *
    111_000 *
    Math.cos((campus.centre.latitude * Math.PI) / 180);
  return Math.hypot(dLat, dLng) <= DEFAULT_CAMPUS_RADIUS_M;
}

/** Text for a coverage badge. */
export const COVERAGE_LABEL: Record<Coverage, string> = {
  available: "Available",
  limited: "Limited coverage",
  mapping: "Mapping in progress",
  coming_soon: "Coming soon",
};


/** True if a record (event, listing, place, post) belongs to a university.
 *  Records saved before multi-university support have no universityId:
 *  they are UNILAG's. */
export function belongsTo(item: any, id: UniversityId): boolean {
  return (item?.universityId || DEFAULT_UNIVERSITY_ID) === id;
}