// lib/campuses/index.ts — the built-in places for each university.
//
// Places saved in the app are searched on the phone itself, so typed search
// is free (no Google charges), exactly as it has always worked for UNILAG.
//
// UNILAG's ~90 places stay in lib/campusData.ts, unchanged. Each new
// university gets its own file here (e.g. lib/campuses/ui.ts) once its
// places are collected; until then its list is empty.
// IDs for new universities must start with the university ID ("ui-1",
// "oau-12"...) so they never clash with UNILAG's numbered places.

import { BUILDINGS } from "../campusData";
import type { UniversityId } from "../universities";

export type Place = {
  id: number | string;
  name: string;
  latitude: number;
  longitude: number;
  icon: string;
  description: string;
  category: string;
  level?: string | null;
  /** Where the place came from, e.g. "osm" (OpenStreetMap), "wikidata". */
  source?: string;
  /** The source's own ID, e.g. "way/123456". */
  sourceRef?: string;
};

const BUILT_IN: Record<UniversityId, Place[]> = {
  unilag: BUILDINGS,
  ui: [],
  oau: [],
  unilorin: [],
  uniben: [],
  babcock: [],
  oou: [],
};

/** The places that ship inside the app for one university. */
export function builtInPlaces(id: UniversityId): Place[] {
  return BUILT_IN[id] ?? [];
}