// lib/mapBuilder.ts — the Map Builder's brain (main admin only).
//
// Pulls a campus outline and every mapped building/amenity inside it from
// OpenStreetMap (Overpass API, free, no key), guesses a category for each,
// and keeps them as drafts until they're named, reviewed and published.
//
// mapDrafts/{uni}/{id}   one draft per building/place (admin only)
// mapMeta/{uni}          import stats for the mapping report (admin only)
// campusConfig/{uni}     outline, centre, status  (see lib/campusLive.ts)
// campusPlaces/{uni}/{id} what students see once published
//
// OpenStreetMap data is © OpenStreetMap contributors (ODbL): the app shows
// that credit on places that came from it. Nothing here is taken from Google.
import { ref, remove, update } from "firebase/database";
import { database } from "./firebase";

// ── Types ──────────────────────────────────────────────────────────────────
export type LatLngPair = [number, number]; // [latitude, longitude]

export type DraftStatus =
  | "imported" // from a source, no reliable name yet
  | "identified" // has a name from a source
  | "reviewed" // position and name checked by the admin
  | "student_verified" // confirmed by a student (Phase 7)
  | "published" // visible to students
  | "ignored"; // not a useful place (kept so re-imports don't bring it back)

export type BuilderCategory =
  | "faculty"
  | "department"
  | "lecture_hall"
  | "classroom"
  | "academic"
  | "hostel"
  | "admin"
  | "library"
  | "medical"
  | "food"
  | "sports"
  | "gate"
  | "transport"
  | "religious"
  | "bank"
  | "shop"
  | "other";

export type Draft = {
  id: string;
  name: string; // "" while unnamed
  kind: BuilderCategory;
  lat: number;
  lng: number;
  footprint?: LatLngPair[];
  areaM2?: number;
  status: DraftStatus;
  source: "osm" | "wikidata" | "official" | "admin" | "student";
  sourceRef?: string;
  /** Where the name came from, when not the same source as the shape
   *  (e.g. "Official list", "Wikidata Q123"). */
  nameSource?: string;
  osmName?: string;
  tags?: Record<string, string>;
  description?: string;
  level?: string;
  addedAt: number;
  updatedAt: number;
};

export const STATUS_LABEL: Record<DraftStatus, string> = {
  imported: "Imported",
  identified: "Identified",
  reviewed: "Reviewed",
  student_verified: "Student verified",
  published: "Published",
  ignored: "Ignored",
};

export const STATUS_COLOR: Record<DraftStatus, string> = {
  imported: "#9aa4a0",
  identified: "#1A73E8",
  reviewed: "#F59E0B",
  student_verified: "#8B5CF6",
  published: "#16A34A",
  ignored: "#d1d5db",
};

/** Builder categories, what they show as in the app, and their pin icon. */
export const CATEGORIES: Record<
  BuilderCategory,
  { label: string; app: string; icon: string }
> = {
  faculty: { label: "Faculty", app: "faculty", icon: "🎓" },
  department: { label: "Department", app: "faculty", icon: "🎓" },
  lecture_hall: { label: "Lecture hall", app: "faculty", icon: "🏫" },
  classroom: { label: "Classroom", app: "faculty", icon: "🏫" },
  academic: { label: "Academic building", app: "faculty", icon: "🏫" },
  hostel: { label: "Hostel", app: "hostel", icon: "🏠" },
  admin: { label: "Administrative", app: "admin", icon: "🏛️" },
  library: { label: "Library", app: "library", icon: "📚" },
  medical: { label: "Medical", app: "medical", icon: "🏥" },
  food: { label: "Food", app: "food", icon: "🍽️" },
  sports: { label: "Sports", app: "sport", icon: "⚽" },
  gate: { label: "Gate", app: "admin", icon: "🚪" },
  transport: { label: "Transport", app: "admin", icon: "🚌" },
  religious: { label: "Religious", app: "admin", icon: "⛪" },
  bank: { label: "Bank / ATM", app: "admin", icon: "🏦" },
  shop: { label: "Shop", app: "admin", icon: "🛍️" },
  other: { label: "Other", app: "admin", icon: "📍" },
};

// ── Geometry ───────────────────────────────────────────────────────────────
const M_PER_DEG = 111_320;

/** Area of a ring in square metres (good enough for campus-sized shapes). */
export function areaM2(ring: LatLngPair[]): number {
  if (ring.length < 3) return 0;
  const lat0 = (ring[0][0] * Math.PI) / 180;
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][1] * M_PER_DEG * Math.cos(lat0);
    const yi = ring[i][0] * M_PER_DEG;
    const xj = ring[j][1] * M_PER_DEG * Math.cos(lat0);
    const yj = ring[j][0] * M_PER_DEG;
    a += xj * yi - xi * yj;
  }
  return Math.abs(a / 2);
}

/** Centre of a ring (area-weighted; falls back to the average). */
export function centroid(ring: LatLngPair[]): LatLngPair {
  if (ring.length === 1) return ring[0];
  let a = 0;
  let cy = 0;
  let cx = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const f = ring[j][1] * ring[i][0] - ring[i][1] * ring[j][0];
    a += f;
    cx += (ring[j][1] + ring[i][1]) * f;
    cy += (ring[j][0] + ring[i][0]) * f;
  }
  if (Math.abs(a) < 1e-14) {
    const s = ring.reduce((p, c) => [p[0] + c[0], p[1] + c[1]], [0, 0]);
    return [s[0] / ring.length, s[1] / ring.length];
  }
  return [cy / (3 * a), cx / (3 * a)];
}

/** Douglas–Peucker line simplification (tolerance in degrees). */
function simplify(points: LatLngPair[], tol: number): LatLngPair[] {
  if (points.length <= 3) return points;
  const sq = (n: number) => n * n;
  const segDist = (p: LatLngPair, a: LatLngPair, b: LatLngPair) => {
    let [y, x] = a;
    let dy = b[0] - y;
    let dx = b[1] - x;
    if (dx !== 0 || dy !== 0) {
      const t = ((p[1] - x) * dx + (p[0] - y) * dy) / (dx * dx + dy * dy);
      if (t > 1) {
        x = b[1];
        y = b[0];
      } else if (t > 0) {
        x += dx * t;
        y += dy * t;
      }
    }
    return sq(p[1] - x) + sq(p[0] - y);
  };
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop()!;
    let maxD = 0;
    let idx = 0;
    for (let i = first + 1; i < last; i++) {
      const d = segDist(points[i], points[first], points[last]);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > tol * tol) {
      keep[idx] = 1;
      stack.push([first, idx], [idx, last]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Simplifies a ring until it has at most `maxPoints` points. */
export function simplifyRing(ring: LatLngPair[], maxPoints: number, startTol = 0.000015) {
  let tol = startTol;
  let out = simplify(ring, tol);
  while (out.length > maxPoints && tol < 0.01) {
    tol *= 1.6;
    out = simplify(ring, tol);
  }
  return out.map(([a, b]) => [round6(a), round6(b)] as LatLngPair);
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** Joins open way segments (from an OSM relation) into closed rings. */
function stitch(segments: LatLngPair[][]): LatLngPair[][] {
  const same = (a: LatLngPair, b: LatLngPair) =>
    Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;
  const left = segments.filter((s) => s.length > 1).map((s) => s.slice());
  const rings: LatLngPair[][] = [];
  while (left.length) {
    let ring = left.shift()!;
    let grew = true;
    while (grew && !same(ring[0], ring[ring.length - 1])) {
      grew = false;
      for (let i = 0; i < left.length; i++) {
        const s = left[i];
        const end = ring[ring.length - 1];
        if (same(end, s[0])) ring = ring.concat(s.slice(1));
        else if (same(end, s[s.length - 1])) ring = ring.concat(s.slice(0, -1).reverse());
        else continue;
        left.splice(i, 1);
        grew = true;
        break;
      }
    }
    rings.push(ring);
  }
  return rings;
}

/** True if [lat, lng] is inside a ring. */
export function inside(lat: number, lng: number, poly: LatLngPair[]): boolean {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i];
    const [yj, xj] = poly[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}

// ── Overpass (OpenStreetMap) ───────────────────────────────────────────────
const OVERPASS = [
  "https://overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];

/** Runs an Overpass query, trying the next public server if one fails. */
export async function overpass(query: string): Promise<any[]> {
  let lastErr: any = null;
  for (const url of OVERPASS) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "data=" + encodeURIComponent(query),
      });
      if (!res.ok) throw new Error(`OpenStreetMap server busy (${res.status})`);
      const json = await res.json();
      return json.elements || [];
    } catch (e) {
      lastErr = e;
    }
  }
  throw new Error(
    (lastErr && lastErr.message) ||
      "Couldn't reach OpenStreetMap. Check your connection and try again in a minute.",
  );
}

export type OutlineCandidate = {
  ref: string; // "way/123" or "relation/456"
  name: string;
  ring: LatLngPair[];
  areaHa: number;
  containsCentre: boolean;
  score: number;
};

/** Finds mapped university outlines near a campus centre, best match first. */
export async function findOutlines(
  centre: { latitude: number; longitude: number },
  names: string[],
): Promise<OutlineCandidate[]> {
  const { latitude: la, longitude: lo } = centre;
  const A = `(around:6000,${la},${lo})`;
  // The university's full name, made safe for a search pattern.
  const nameRe = (names[0] || "").replace(/[^A-Za-z0-9 ]/g, ".");
  const els = await overpass(
    `[out:json][timeout:60];(` +
      `way["amenity"~"university|college"]${A};` +
      `relation["amenity"~"university|college"]${A};` +
      `way["landuse"="education"]${A};` +
      `relation["landuse"="education"]${A};` +
      (nameRe
        ? `way["name"~"${nameRe}",i]${A};relation["name"~"${nameRe}",i]${A};`
        : "") +
      `);out geom tags;`,
  );
  const wanted = names.map((n) => n.toLowerCase());
  const out: OutlineCandidate[] = [];
  for (const el of els) {
    let rings: LatLngPair[][] = [];
    if (el.type === "way" && Array.isArray(el.geometry)) {
      rings = [el.geometry.map((g: any) => [g.lat, g.lon] as LatLngPair)];
    } else if (el.type === "relation" && Array.isArray(el.members)) {
      rings = stitch(
        el.members
          .filter((m: any) => m.role === "outer" && Array.isArray(m.geometry))
          .map((m: any) => m.geometry.map((g: any) => [g.lat, g.lon] as LatLngPair)),
      );
    }
    const ring = rings.sort((a, b) => areaM2(b) - areaM2(a))[0];
    if (!ring || ring.length < 4) continue;
    const name = String(el.tags?.name || el.tags?.["name:en"] || "Unnamed campus area");
    const lname = name.toLowerCase();
    const containsCentre = inside(la, lo, ring);
    const nameHit = wanted.some((w) => w && (lname.includes(w) || w.includes(lname)));
    const ha = areaM2(ring) / 10_000;
    // Single buildings tagged as "university" aren't a campus outline.
    if (ha < 5) continue;
    out.push({
      ref: `${el.type}/${el.id}`,
      name,
      ring,
      areaHa: Math.round(ha),
      containsCentre,
      score: (nameHit ? 100 : 0) + (containsCentre ? 50 : 0) + Math.min(ha / 50, 20),
    });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** A circle-shaped outline, for campuses OpenStreetMap hasn't outlined. */
export function circleRing(
  centre: { latitude: number; longitude: number },
  km: number,
): LatLngPair[] {
  const pts: LatLngPair[] = [];
  const dLat = (km * 1000) / M_PER_DEG;
  const dLng = dLat / Math.cos((centre.latitude * Math.PI) / 180);
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * 2 * Math.PI;
    pts.push([round6(centre.latitude + dLat * Math.sin(a)), round6(centre.longitude + dLng * Math.cos(a))]);
  }
  return pts;
}

/** Finds the campus for you: looks up everything on OpenStreetMap whose name
 *  contains the university's name (gates, faculties, the zoo, halls…), puts
 *  the centre in the middle of them and sizes a circle to cover most of them. */
export async function autoCircle(
  near: { latitude: number; longitude: number },
  fullName: string,
): Promise<{ centre: { latitude: number; longitude: number }; km: number; count: number }> {
  const nameRe = fullName.replace(/[^A-Za-z0-9 ]/g, ".");
  const els = await overpass(
    `[out:json][timeout:60];nwr["name"~"${nameRe}",i](around:10000,${near.latitude},${near.longitude});out center tags;`,
  );
  const pts: LatLngPair[] = els
    .map((e: any) => (e.type === "node" ? [e.lat, e.lon] : e.center ? [e.center.lat, e.center.lon] : null))
    .filter((p: any): p is LatLngPair => !!p && typeof p[0] === "number");
  if (pts.length < 3) {
    throw new Error(
      `Only ${pts.length} place(s) named "${fullName}" on OpenStreetMap — not enough to find the campus. Use Set centre instead.`,
    );
  }
  const median = (a: number[]) => {
    const s = [...a].sort((x, y) => x - y);
    return s[Math.floor(s.length / 2)];
  };
  const la = median(pts.map((p) => p[0]));
  const lo = median(pts.map((p) => p[1]));
  const dists = pts
    .map(([a, b]) => Math.hypot((a - la) * M_PER_DEG, (b - lo) * M_PER_DEG * Math.cos((la * Math.PI) / 180)))
    .sort((x, y) => x - y);
  const p85 = dists[Math.min(dists.length - 1, Math.floor(dists.length * 0.85))];
  const km = Math.min(3, Math.max(0.75, Math.round(((p85 + 200) / 1000) * 4) / 4));
  return { centre: { latitude: round6(la), longitude: round6(lo) }, km, count: pts.length };
}



/** Saves where the map opens for this campus. */
export async function setCentre(uni: string, lat: number, lng: number) {
  await update(ref(database, `campusConfig/${uni}`), {
    centre: { latitude: round6(lat), longitude: round6(lng) },
    updatedAt: Date.now(),
  });
}

/** Guesses a category from OpenStreetMap tags and the name. */
export function guessCategory(tags: Record<string, string>, name: string): BuilderCategory {
  const n = (name || "").toLowerCase();
  const am = tags.amenity || "";
  const b = tags.building || "";
  const le = tags.leisure || "";
  if (tags.barrier === "gate" || /\bgate\b/.test(n)) return "gate";
  if (am === "library" || /library/.test(n)) return "library";
  if (
    ["clinic", "hospital", "doctors", "pharmacy", "dentist"].includes(am) ||
    b === "hospital" ||
    /clinic|health cent|hospital|medical cent|pharmacy/.test(n)
  )
    return "medical";
  if (
    ["restaurant", "cafe", "fast_food", "food_court", "canteen"].includes(am) ||
    /cafeteria|canteen|restaurant|eatery|buttery|food/.test(n)
  )
    return "food";
  if (
    ["pitch", "sports_centre", "stadium", "track", "swimming_pool", "fitness_centre", "sports_hall"].includes(le) ||
    /stadium|sports|pitch|court|swimming|gym|field/.test(n)
  )
    return "sports";
  if (am === "place_of_worship" || ["church", "mosque", "chapel", "cathedral"].includes(b) || /chapel|mosque|church|cathedral/.test(n))
    return "religious";
  if (/lecture theat|\blt\s?\d|lecture hall|auditorium|theatre\b/.test(n)) return "lecture_hall";
  if (
    b === "dormitory" ||
    /hostel|hall of residence|halls? of res|lodge|quarters/.test(n) ||
    (/\bhall\b/.test(n) && !/lecture|exam|theatre|assembly|dining|sports|multipurpose|conference|senate|town/.test(n))
  )
    return "hostel";
  if (/faculty|college of|school of|institute of/.test(n)) return "faculty";
  if (/department|dept\b/.test(n)) return "department";
  if (/classroom|class room|lecture room/.test(n)) return "classroom";
  if (/senate|registry|bursary|admin|vice.chancellor|registrar|office|secretariat/.test(n) || am === "townhall")
    return "admin";
  if (am === "bank" || am === "atm" || /bank\b|atm\b/.test(n)) return "bank";
  if (["bus_station", "taxi", "parking", "fuel"].includes(am) || /park\b|bus stop|motor/.test(n)) return "transport";
  if (tags.shop) return "shop";
  if (["university", "college", "school"].includes(b)) return "academic";
  return "other";
}

/** Building types skipped on import when they have no name. */
const SKIP_BUILDINGS = new Set([
  "house", "residential", "apartments", "detached", "semidetached_house", "terrace",
  "bungalow", "garage", "garages", "carport", "shed", "roof", "hut", "cabin",
  "construction", "ruins", "static_caravan", "toilets", "transformer_tower", "service",
]);
/** Unnamed buildings smaller than this (m²) are skipped on import: in
 *  Nigeria most houses are mapped as plain "building", so size is what
 *  separates them from faculties, lecture theatres and halls. Small campus
 *  places can still be added by hand with "Add place". */
const MIN_UNNAMED_M2 = 300;

const KEEP_TAGS = ["building", "amenity", "leisure", "barrier", "shop", "religion", "building:levels", "operator"];

export type ImportResult = {
  drafts: Draft[];
  roads: number;
  paths: number;
  named: number;
};

/** Pulls every mapped building and useful place inside a campus outline. */
export async function importFromOSM(outline: LatLngPair[]): Promise<ImportResult> {
  const poly = simplifyRing(outline, 120, 0.0001)
    .map(([a, b]) => `${a} ${b}`)
    .join(" ");
  const P = `(poly:"${poly}")`;
  const els = await overpass(
    `[out:json][timeout:180];(` +
      `way["building"]${P};` +
      `way["amenity"]${P};node["amenity"]${P};` +
      `way["leisure"~"pitch|sports_centre|stadium|track|swimming_pool|fitness_centre|sports_hall"]${P};` +
      `node["leisure"~"pitch|sports_centre|stadium|track|swimming_pool|fitness_centre"]${P};` +
      `node["barrier"="gate"]${P};` +
      `node["shop"]${P};` +
      `);out geom tags;`,
  );
  const ways = await overpass(
    `[out:json][timeout:90];(way["highway"]${P};);out tags;`,
  );
  const paths = ways.filter((w: any) =>
    /footway|path|pedestrian|steps|cycleway/.test(w.tags?.highway || ""),
  ).length;

  const now = Date.now();
  const drafts: Draft[] = [];
  for (const el of els) {
    const tags: Record<string, string> = el.tags || {};
    // Car parks, benches, waste bins and the like aren't campus places.
    if (["bench", "waste_basket", "parking_space", "bicycle_parking", "vending_machine", "toilets", "drinking_water", "waste_disposal"].includes(tags.amenity || ""))
      continue;
    let lat: number;
    let lng: number;
    let footprint: LatLngPair[] | undefined;
    let area = 0;
    if (el.type === "node") {
      lat = el.lat;
      lng = el.lon;
    } else if (Array.isArray(el.geometry) && el.geometry.length >= 3) {
      const ring = el.geometry.map((g: any) => [g.lat, g.lon] as LatLngPair);
      [lat, lng] = centroid(ring);
      area = areaM2(ring);
      footprint = simplifyRing(ring, 14);
    } else continue;
    const name = String(
      tags.name || tags["name:en"] || tags.official_name || tags.alt_name || tags.short_name || "",
    ).slice(0, 120);
    // Unnamed houses, garages, sheds and tiny structures aren't campus places.
    if (!name && tags.building && (SKIP_BUILDINGS.has(tags.building) || (area > 0 && area < MIN_UNNAMED_M2)))
      continue;
    const keptTags: Record<string, string> = {};
    for (const k of KEEP_TAGS) if (tags[k]) keptTags[k.replace(":", "_")] = String(tags[k]).slice(0, 60);
    const kind = guessCategory(tags, name);
    drafts.push({
      id: `osm-${el.type}-${el.id}`,
      name,
      kind,
      lat: round6(lat),
      lng: round6(lng),
      ...(footprint ? { footprint } : {}),
      ...(area ? { areaM2: Math.round(area) } : {}),
      status: name ? "identified" : "imported",
      source: "osm",
      sourceRef: `${el.type}/${el.id}`,
      ...(name ? { osmName: name } : {}),
      tags: keptTags,
      addedAt: now,
      updatedAt: now,
    });
  }
  return {
    drafts,
    roads: ways.length - paths,
    paths,
    named: drafts.filter((d) => d.name).length,
  };
}

/** Merges a fresh import into the existing drafts without losing your work:
 *  your names, categories and statuses are kept; ignored ones stay ignored. */
export function mergeImport(existing: Record<string, Draft>, fresh: Draft[]) {
  const changes: Record<string, Draft> = {};
  let added = 0;
  let updated = 0;
  for (const f of fresh) {
    const old = existing[f.id];
    if (!old) {
      changes[f.id] = f;
      added++;
      continue;
    }
    if (old.status === "ignored") continue;
    const untouched = old.status === "imported" || old.status === "identified";
    changes[f.id] = {
      ...old,
      footprint: f.footprint,
      areaM2: f.areaM2,
      tags: f.tags,
      osmName: f.osmName,
      ...(untouched
        ? {
            name: old.name || f.name,
            kind: old.name ? old.kind : f.kind,
            lat: f.lat,
            lng: f.lng,
            status: old.name || f.name ? "identified" : "imported",
          }
        : {}),
      updatedAt: Date.now(),
    };
    updated++;
  }
  return { changes, added, updated };
}

// ── Saving ─────────────────────────────────────────────────────────────────
/** Firebase drops undefined values, so strip them before saving. */
function clean<T extends object>(o: T): T {
  return JSON.parse(JSON.stringify(o));
}

/** Saves many drafts in batches (large campuses have thousands). */
export async function saveDrafts(uni: string, drafts: Record<string, Draft>) {
  const ids = Object.keys(drafts);
  for (let i = 0; i < ids.length; i += 400) {
    const batch: Record<string, any> = {};
    for (const id of ids.slice(i, i + 400)) batch[id] = clean(drafts[id]);
    await update(ref(database, `mapDrafts/${uni}`), batch);
  }
}

export async function saveDraft(uni: string, d: Draft) {
  await update(ref(database, `mapDrafts/${uni}/${d.id}`), clean({ ...d, updatedAt: Date.now() }));
}

/** What students get for a published draft. */
function placeFor(d: Draft) {
  const c = CATEGORIES[d.kind] || CATEGORIES.other;
  const desc = [c.label, d.description].filter(Boolean).join(" · ");
  return clean({
    name: d.name.trim(),
    latitude: d.lat,
    longitude: d.lng,
    icon: d.kind === "religious" && d.tags?.religion === "muslim" ? "🕌" : c.icon,
    category: c.app,
    description: desc.slice(0, 1000),
    level: d.level || null,
    source: d.source,
    sourceRef: d.sourceRef || null,
    updatedAt: Date.now(),
  });
}

/** Publishes drafts so students see them (each must have a name). */
export async function publishDrafts(uni: string, drafts: Draft[]) {
  const ok = drafts.filter((d) => d.name.trim());
  for (let i = 0; i < ok.length; i += 300) {
    const places: Record<string, any> = {};
    const marks: Record<string, any> = {};
    for (const d of ok.slice(i, i + 300)) {
      places[d.id] = placeFor(d);
      marks[`${d.id}/status`] = "published";
      marks[`${d.id}/updatedAt`] = Date.now();
    }
    await update(ref(database, `campusPlaces/${uni}`), places);
    await update(ref(database, `mapDrafts/${uni}`), marks);
  }
  return ok.length;
}

/** Takes a place away from students again (the draft goes back to Reviewed). */
export async function unpublishDraft(uni: string, d: Draft) {
  await remove(ref(database, `campusPlaces/${uni}/${d.id}`));
  await saveDraft(uni, { ...d, status: "reviewed" });
}

/** Saves the campus outline (and a centre inside it) for the app to use. */
export async function saveOutline(uni: string, ring: LatLngPair[], ref_: string) {
  const outline = simplifyRing(ring, 300, 0.00003);
  const [la, lo] = centroid(outline);
  await update(ref(database, `campusConfig/${uni}`), {
    outline,
    centre: { latitude: round6(la), longitude: round6(lo) },
    updatedAt: Date.now(),
  });
  await update(ref(database, `mapMeta/${uni}`), { outlineSource: `osm ${ref_}` });
}

export async function setCoverage(uni: string, coverage: string) {
  await update(ref(database, `campusConfig/${uni}`), { coverage, updatedAt: Date.now() });
}

// ── Clean-up ───────────────────────────────────────────────────────────────
/** Removes a school's drafts (except published ones) and its import stats,
 *  so you can start the import again. Published places stay live. */
export async function clearDrafts(uni: string, drafts: Draft[]) {
  const ids = drafts.filter((d) => d.status !== "published").map((d) => d.id);
  for (let i = 0; i < ids.length; i += 500) {
    const batch: Record<string, null> = {};
    for (const id of ids.slice(i, i + 500)) batch[id] = null;
    await update(ref(database, `mapDrafts/${uni}`), batch);
  }
  await update(ref(database, `mapMeta/${uni}`), {
    roads: null,
    paths: null,
    lastImportAt: null,
  });
  return ids.length;
}

/** Marks unnamed drafts smaller than `minM2` as ignored. */
export async function ignoreSmallUnnamed(uni: string, drafts: Draft[], minM2: number) {
  const marks: Record<string, any> = {};
  let n = 0;
  for (const d of drafts) {
    if (!d.name && (d.status === "imported" || d.status === "identified") && (d.areaM2 || 0) < minM2) {
      marks[`${d.id}/status`] = "ignored";
      n++;
    }
  }
  const keys = Object.keys(marks);
  for (let i = 0; i < keys.length; i += 800) {
    const batch: Record<string, any> = {};
    for (const k of keys.slice(i, i + 800)) batch[k] = marks[k];
    await update(ref(database, `mapDrafts/${uni}`), batch);
  }
  return n;
}

// ── Review list (many decisions pasted at once) ────────────────────────────
/** One line per place:  id | review or ignore | new name | category | description
 *  An empty part leaves that field as it is. Text after # is a note. */
export async function applyReviewList(uni: string, drafts: Record<string, Draft>, text: string) {
  const updates: Record<string, any> = {};
  const now = Date.now();
  let reviewed = 0;
  let ignored = 0;
  const notFound: string[] = [];
  const problems: string[] = [];
  // Start a new line before every place id, in case the line breaks were
  // lost when copying (the whole list then arrives as one long line).
  const lines = text
    .replace(/\s+(?=(osm-(?:way|node|relation)-\d+|wd-Q\d+|admin-[\w-]+)\s*\|)/g, "\n")
    .split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.replace(/(^|\s)#.*$/, "").trim();
    if (!line) continue;
    const [id, action = "", name = "", kind = "", description = ""] = line.split("|").map((t) => t.trim());
    const d = drafts[id];
    if (!d) {
      notFound.push(id);
      continue;
    }
    if (d.status === "published") {
      problems.push(`${d.name || id}: already published, left as it is`);
      continue;
    }
    const act = action.toLowerCase();
    if (act === "ignore") {
      updates[`${id}/status`] = "ignored";
      updates[`${id}/updatedAt`] = now;
      ignored++;
      continue;
    }
    if (act !== "review") {
      problems.push(`${id}: "${action}" isn't review or ignore`);
      continue;
    }
    if (kind && !(kind in CATEGORIES)) {
      problems.push(`${id}: unknown category "${kind}"`);
      continue;
    }
    const finalName = (name || d.name || "").slice(0, 120);
    if (!finalName) {
      problems.push(`${id}: needs a name`);
      continue;
    }
    updates[`${id}/name`] = finalName;
    if (kind) updates[`${id}/kind`] = kind;
    if (description) updates[`${id}/description`] = description.slice(0, 300);
    updates[`${id}/status`] = "reviewed";
    updates[`${id}/updatedAt`] = now;
    reviewed++;
  }
  const keys = Object.keys(updates);
  for (let i = 0; i < keys.length; i += 800) {
    const batch: Record<string, any> = {};
    for (const k of keys.slice(i, i + 800)) batch[k] = updates[k];
    await update(ref(database, `mapDrafts/${uni}`), batch);
  }
  if (!reviewed && !ignored && !notFound.length && !problems.length)
    throw new Error("No places found in the box. Paste the whole review list into the review list box, then press Apply.");
  return { reviewed, ignored, notFound, problems };
}

// ── Wikidata (free to reuse: CC0) ──────────────────────────────────────────
export type WikiItem = { qid: string; name: string; type: string; lat: number; lng: number };

/** Named places on Wikidata within a campus outline. */
export async function wikidataInOutline(outline: LatLngPair[]): Promise<WikiItem[]> {
  const [cla, clo] = centroid(outline);
  // Radius that covers the whole outline (km).
  const km =
    Math.max(
      ...outline.map(([a, b]) =>
        Math.hypot((a - cla) * M_PER_DEG, (b - clo) * M_PER_DEG * Math.cos((cla * Math.PI) / 180)),
      ),
    ) /
      1000 +
    0.1;
  const q = `SELECT ?item ?itemLabel ?coord ?typeLabel WHERE {
    SERVICE wikibase:around { ?item wdt:P625 ?coord .
      bd:serviceParam wikibase:center "Point(${clo} ${cla})"^^geo:wktLiteral .
      bd:serviceParam wikibase:radius "${km.toFixed(2)}" . }
    OPTIONAL { ?item wdt:P31 ?type . }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "en" . }
  } LIMIT 800`;
  let json: any = null;
  try {
    const res = await fetch(
      "https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(q),
    );
    if (res.ok) json = await res.json();
  } catch {}
  // Wikidata's query service can be slow or blocked: fall back to the
  // Wikipedia/Wikidata place search, which is lighter.
  if (!json) return wikiGeoFallback(outline, cla, clo, km);
  const seen = new Map<string, WikiItem>();
  for (const b of json?.results?.bindings || []) {
    const qid = String(b.item?.value || "").split("/").pop() || "";
    const name = String(b.itemLabel?.value || "");
    const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(String(b.coord?.value || ""));
    if (!qid || !m || !name || /^Q\d+$/.test(name)) continue;
    const lng = parseFloat(m[1]);
    const lat = parseFloat(m[2]);
    if (!inside(lat, lng, outline)) continue;
    if (!seen.has(qid)) seen.set(qid, { qid, name: name.slice(0, 120), type: String(b.typeLabel?.value || ""), lat, lng });
  }
  return Array.from(seen.values());
}

/** Backup search: Wikipedia articles with a location inside the campus,
 *  with their Wikidata IDs (names and positions are plain facts). */
async function wikiGeoFallback(
  outline: LatLngPair[],
  cla: number,
  clo: number,
  km: number,
): Promise<WikiItem[]> {
  const url =
    "https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*" +
    `&generator=geosearch&ggscoord=${cla}|${clo}&ggsradius=${Math.min(10000, Math.round(km * 1000))}` +
    "&ggslimit=500&prop=coordinates|pageprops&ppprop=wikibase_item&colimit=500";
  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    throw new Error("Couldn't reach Wikidata or Wikipedia. Check your internet connection and try again.");
  }
  if (!res.ok) throw new Error(`Wikipedia is busy (${res.status}). Try again in a minute.`);
  const json = await res.json();
  const out: WikiItem[] = [];
  for (const p of Object.values(json?.query?.pages || {}) as any[]) {
    const c = p.coordinates?.[0];
    const qid = p.pageprops?.wikibase_item;
    if (!c || !qid || !p.title) continue;
    if (!inside(c.lat, c.lon, outline)) continue;
    out.push({ qid, name: String(p.title).slice(0, 120), type: "", lat: c.lat, lng: c.lon });
  }
  return out;
}

/** Gives Wikidata names to unnamed buildings they sit in (or very near),
 *  and adds the rest as new places. Named buildings are never overwritten. */
export function matchWikidata(drafts: Record<string, Draft>, items: WikiItem[]) {
  const changes: Record<string, Draft> = {};
  let named = 0;
  let added = 0;
  let skipped = 0;
  const list = Object.values(drafts).filter((d) => d.status !== "ignored");
  const now = Date.now();
  for (const w of items) {
    if (list.some((d) => d.sourceRef === `wikidata/${w.qid}` || d.nameSource === `Wikidata ${w.qid}`)) {
      skipped++;
      continue;
    }
    const host =
      list.find((d) => d.footprint && d.footprint.length >= 3 && inside(w.lat, w.lng, d.footprint)) ||
      list
        .map((d) => ({
          d,
          m: Math.hypot((d.lat - w.lat) * M_PER_DEG, (d.lng - w.lng) * M_PER_DEG * Math.cos((w.lat * Math.PI) / 180)),
        }))
        .filter((x) => x.m <= 30)
        .sort((a, b) => a.m - b.m)[0]?.d;
    if (host && host.name) {
      skipped++;
      continue;
    }
    if (host) {
      changes[host.id] = {
        ...host,
        name: w.name,
        kind: host.kind === "other" || host.kind === "academic" ? guessCategory({}, `${w.name} ${w.type}`) : host.kind,
        status: "identified",
        nameSource: `Wikidata ${w.qid}`,
        updatedAt: now,
      };
      named++;
    } else {
      const id = `wd-${w.qid}`;
      changes[id] = {
        id,
        name: w.name,
        kind: guessCategory({}, `${w.name} ${w.type}`),
        lat: round6(w.lat),
        lng: round6(w.lng),
        status: "identified",
        source: "wikidata",
        sourceRef: `wikidata/${w.qid}`,
        addedAt: now,
        updatedAt: now,
      };
      added++;
    }
  }
  return { changes, named, added, skipped };
}

// ── Nearby photos (Wikimedia Commons, for looking only) ────────────────────
export type NearbyPhoto = { title: string; thumb: string; page: string; metres: number };

/** Geotagged Commons photos within ~150 m: their captions often say what
 *  a building is. They're shown to you only — nothing is copied. */
export async function photosNear(lat: number, lng: number): Promise<NearbyPhoto[]> {
  const url =
    "https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*" +
    `&generator=geosearch&ggscoord=${lat}|${lng}&ggsradius=150&ggsnamespace=6&ggslimit=20` +
    "&prop=imageinfo|coordinates&iiprop=url&iiurlwidth=260";
  const res = await fetch(url);
  if (!res.ok) throw new Error("Couldn't load photos right now.");
  const json = await res.json();
  return Object.values(json?.query?.pages || {})
    .map((p: any) => {
      const c = p.coordinates?.[0];
      const metres = c
        ? Math.round(Math.hypot((c.lat - lat) * M_PER_DEG, (c.lon - lng) * M_PER_DEG * Math.cos((lat * Math.PI) / 180)))
        : 999;
      return {
        title: String(p.title || "").replace(/^File:/, "").replace(/\.[a-z]+$/i, ""),
        thumb: p.imageinfo?.[0]?.thumburl || "",
        page: p.imageinfo?.[0]?.descriptionurl || "",
        metres,
      };
    })
    .filter((p) => p.thumb)
    .sort((a, b) => a.metres - b.metres);
}

// ── Official name list (paste from the university's website) ───────────────
/** Saves the list of official names you pasted (one per line). */
export async function saveNameList(uni: string, names: string[]) {
  await update(ref(database, `mapMeta/${uni}`), { nameList: names.slice(0, 1000) });
}

/** Lets students see the names still waiting for a building, so one who
 *  searches for it can add it to the map when they're there. */
export async function shareUnplaced(uni: string, names: string[]) {
  await update(ref(database, `campusConfig/${uni}`), {
    unplaced: names.slice(0, 300),
    updatedAt: Date.now(),
  });
}

// ── Report ─────────────────────────────────────────────────────────────────
export function mappingReport(drafts: Draft[], meta: any, hasOutline: boolean) {
  const live = drafts.filter((d) => d.status !== "ignored");
  const count = (f: (d: Draft) => boolean) => live.filter(f).length;
  const byKind = (k: BuilderCategory[]) => count((d) => k.includes(d.kind) && !!d.name);
  return {
    outline: hasOutline,
    total: live.length,
    imported: count((d) => d.source === "osm"),
    named: count((d) => !!d.name),
    unnamed: count((d) => !d.name),
    identified: count((d) => d.status === "identified"),
    reviewed: count((d) => d.status === "reviewed"),
    studentVerified: count((d) => d.status === "student_verified"),
    published: count((d) => d.status === "published"),
    ignored: drafts.length - live.length,
    hostels: byKind(["hostel"]),
    faculties: byKind(["faculty", "department"]),
    lectureHalls: byKind(["lecture_hall", "classroom"]),
    roads: meta?.roads ?? null,
    paths: meta?.paths ?? null,
    lastImportAt: meta?.lastImportAt ?? null,
    sources: Array.from(new Set(live.map((d) => d.source))),
  };
}