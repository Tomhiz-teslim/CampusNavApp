// lib/campusLive.ts — campus settings and published places from the database.
//
// campusConfig/{uni} = { coverage, centre: {latitude, longitude},
//                        outline: [[lat, lng], …], updatedAt }
//   Set by the main admin in the Map Builder. Overrides the defaults in
//   lib/universities.ts without a new app release.
// campusPlaces/{uni}/{id} = { name, latitude, longitude, icon, category,
//                            description, level, source, sourceRef, updatedAt }
//   Places published in the Map Builder. Each student loads only their own
//   school's list, and a copy is kept on the phone, so search stays instant
//   and free (it runs on the phone, like UNILAG's built-in list).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onValue, ref } from "firebase/database";
import { useEffect, useState } from "react";
import type { Place } from "./campuses";
import { database } from "./firebase";
import type { Coverage, LatLng, University } from "./universities";

export type CampusConfig = {
  coverage?: Coverage;
  centre?: LatLng;
  /** Campus outline as [latitude, longitude] points. */
  outline?: [number, number][];
  /** Official names not on the map yet. Students who search for one are
   *  asked to add it when they're there. */
  unplaced?: string[];
  updatedAt?: number;
};

// ── Campus settings (one small shared listener for all schools) ───────────
let configs: Record<string, CampusConfig> = {};
const configSubs = new Set<(c: Record<string, CampusConfig>) => void>();
let configsStarted = false;

function startConfigs() {
  if (configsStarted) return;
  configsStarted = true;
  onValue(
    ref(database, "campusConfig"),
    (snap) => {
      configs = snap.val() || {};
      configSubs.forEach((f) => f(configs));
    },
    () => {},
  );
}

/** Every school's live settings from the database. */
export function useCampusConfigs(): Record<string, CampusConfig> {
  const [c, setC] = useState(configs);
  useEffect(() => {
    startConfigs();
    configSubs.add(setC);
    setC(configs);
    return () => {
      configSubs.delete(setC);
    };
  }, []);
  return c;
}

/** A university with its live settings (status, centre, outline) applied.
 *  The settings belong to its main campus. */
export function applyCampusConfig(uni: University, cfg?: CampusConfig): University {
  if (!cfg) return uni;
  return {
    ...uni,
    coverage: cfg.coverage || uni.coverage,
    campuses: uni.campuses.map((c, i) =>
      i === 0
        ? {
            ...c,
            centre: cfg.centre || c.centre,
            centreChecked: cfg.centre ? true : c.centreChecked,
            outline: Array.isArray(cfg.outline) && cfg.outline.length >= 3 ? cfg.outline : c.outline,
          }
        : c,
    ),
  };
}

// ── Published places for one school ─────────────────────────────────────
const CACHE_KEY = (uni: string) => `campusPlaces:v1:${uni}`;

function toPlace(id: string, p: any): Place | null {
  if (!p || typeof p.name !== "string") return null;
  if (typeof p.latitude !== "number" || typeof p.longitude !== "number") return null;
  return {
    id,
    name: p.name,
    latitude: p.latitude,
    longitude: p.longitude,
    icon: typeof p.icon === "string" ? p.icon : "📍",
    description: typeof p.description === "string" ? p.description : "",
    category: typeof p.category === "string" ? p.category : "other",
    level: typeof p.level === "string" ? p.level : null,
    source: typeof p.source === "string" ? p.source : undefined,
    sourceRef: typeof p.sourceRef === "string" ? p.sourceRef : undefined,
  };
}

/** The places published for one university (from the phone's copy first,
 *  then kept up to date from the database). */
export function useCampusPlaces(uniId: string): Place[] {
  const [places, setPlaces] = useState<Place[]>([]);
  useEffect(() => {
    let alive = true;
    setPlaces([]);
    AsyncStorage.getItem(CACHE_KEY(uniId))
      .then((t) => {
        if (alive && t) {
          try {
            setPlaces(JSON.parse(t));
          } catch {}
        }
      })
      .catch(() => {});
    const stop = onValue(
      ref(database, `campusPlaces/${uniId}`),
      (snap) => {
        const v = snap.val() || {};
        const list = Object.entries(v)
          .map(([id, p]) => toPlace(id, p))
          .filter((p): p is Place => !!p);
        if (!alive) return;
        setPlaces(list);
        AsyncStorage.setItem(CACHE_KEY(uniId), JSON.stringify(list)).catch(() => {});
      },
      () => {},
    );
    return () => {
      alive = false;
      stop();
    };
  }, [uniId]);
  return places;
}