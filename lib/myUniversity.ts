// lib/myUniversity.ts — the signed-in student's university and campus.
//
// Reads users/{uid}/universityId (new accounts), users/{uid}/university
// (older accounts saved the name) and users/{uid}/campusId. Accounts with
// nothing saved, and guests, are UNILAG — so existing users see no change.
// One shared listener serves every screen that asks.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { onAuthStateChanged } from "firebase/auth";
import { onValue, ref } from "firebase/database";
import { useEffect, useState } from "react";
import { applyCampusConfig, useCampusConfigs } from "./campusLive";
import { auth, database } from "./firebase";
import {
  Campus,
  DEFAULT_UNIVERSITY_ID,
  getCampus,
  getUniversity,
  UNIVERSITIES,
  University,
  UniversityId,
  universityIdFromProfile,
} from "./universities";

type Mine = {
  universityId: UniversityId;
  campusId: string | null;
  /** false until the database has answered (the app shows UNILAG meanwhile). */
  loaded: boolean;
};

// The last known school is kept on the device, so the app opens straight on
// it instead of showing UNILAG for a moment while the database answers.
const CACHE_KEY = "cn.myUniversity";
function parseCache(v: string | null): Mine | null {
  try {
    const c = v ? JSON.parse(v) : null;
    if (c && UNIVERSITIES.some((u) => u.id === c.universityId)) {
      return { universityId: c.universityId, campusId: c.campusId ?? null, loaded: false };
    }
  } catch {}
  return null;
}
function saveCache(m: Mine) {
  const v = JSON.stringify({ universityId: m.universityId, campusId: m.campusId });
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(CACHE_KEY, v);
  } catch {}
  AsyncStorage.setItem(CACHE_KEY, v).catch(() => {});
}
// Web: read it straight away, before the first screen is drawn.
function webCache(): Mine | null {
  try {
    return typeof localStorage !== "undefined" ? parseCache(localStorage.getItem(CACHE_KEY)) : null;
  } catch {
    return null;
  }
}

let current: Mine = webCache() || {
  universityId: DEFAULT_UNIVERSITY_ID,
  campusId: null,
  loaded: false,
};
const subscribers = new Set<(m: Mine) => void>();
let started = false;

function publish(next: Mine) {
  current = next;
  if (next.loaded) saveCache(next);
  subscribers.forEach((s) => s(current));
}

function start() {
  if (started) return;
  started = true;
  // Android app: the saved school arrives a moment later, still before the database.
  AsyncStorage.getItem(CACHE_KEY)
    .then((v) => {
      const c = parseCache(v);
      if (c && !current.loaded) publish(c);
    })
    .catch(() => {});
  let stops: (() => void)[] = [];
  onAuthStateChanged(auth, (user) => {
    stops.forEach((s) => s());
    stops = [];
    if (!user) {
      publish({ universityId: DEFAULT_UNIVERSITY_ID, campusId: null, loaded: true });
      return;
    }
    const fields = ["universityId", "university", "campusId"];
    const raw: Record<string, any> = {};
    const answered = new Set<string>();
    const update = () => {
      if (answered.size < fields.length) return;
      publish({
        universityId: universityIdFromProfile(raw),
        campusId: raw.campusId ?? null,
        loaded: true,
      });
    };
    for (const f of fields) {
      stops.push(
        onValue(
          ref(database, `users/${user.uid}/${f}`),
          (snap) => {
            raw[f] = snap.val();
            answered.add(f);
            update();
          },
          () => {
            // Offline or not allowed: treat as nothing saved (UNILAG).
            answered.add(f);
            update();
          },
        ),
      );
    }
  });
}

/** The signed-in user's university ID right now (UNILAG until known). */
export function currentUniversityId(): UniversityId {
  start();
  return current.universityId;
}

/** The current user's university and campus (UNILAG until known). */
export function useMyUniversity(): {
  university: University;
  campus: Campus;
  loaded: boolean;
} {
  const [mine, setMine] = useState<Mine>(current);
  // Live settings from the Map Builder (status, centre, outline).
  const configs = useCampusConfigs();
  useEffect(() => {
    start();
    subscribers.add(setMine);
    setMine(current);
    return () => {
      subscribers.delete(setMine);
    };
  }, []);
  const base = getUniversity(mine.universityId);
  const university = applyCampusConfig(base, configs[base.id]);
  return {
    university,
    campus: getCampus(university, mine.campusId),
    loaded: mine.loaded,
  };
}