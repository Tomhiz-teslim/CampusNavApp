// lib/directions.web.ts
// Web version: Google blocks the Directions web address from browsers (CORS),
// so this uses the Maps JavaScript API's DirectionsService instead.
// Same exports and same return shape as lib/directions.ts.

export interface DirectionStep {
  instruction: string;
  distance: string;
  duration: string;
  distanceValue: number;
  durationValue: number;
  maneuver: string;
  startLocation: { lat: number; lng: number };
  endLocation: { lat: number; lng: number };
}

export interface DirectionsResult {
  steps: DirectionStep[];
  totalDistance: string;
  totalDuration: string;
  totalDistanceValue: number;
  totalDurationValue: number;
  polylinePoints: { latitude: number; longitude: number }[];
}

// Wait for the Maps script (loaded by webMaps.tsx) to be ready.
async function waitForGoogleMaps(timeoutMs = 10000): Promise<any | null> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const g = (globalThis as any).google;
    if (g?.maps) return g.maps;
    await new Promise((r) => setTimeout(r, 200));
  }
  return null;
}

let servicePromise: Promise<any> | null = null;

async function getDirectionsService(): Promise<any | null> {
  if (!servicePromise) {
    servicePromise = (async () => {
      const maps = await waitForGoogleMaps();
      if (!maps) return null;
      if (typeof maps.importLibrary === "function") {
        const routes = await maps.importLibrary("routes");
        return new routes.DirectionsService();
      }
      return new maps.DirectionsService();
    })().catch((e) => {
      servicePromise = null;
      throw e;
    });
  }
  return servicePromise;
}

const ll = (p: any) => ({
  lat: typeof p?.lat === "function" ? p.lat() : (p?.lat ?? 0),
  lng: typeof p?.lng === "function" ? p.lng() : (p?.lng ?? 0),
});

export async function fetchDirections(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number,
  mode: "walking" | "driving" = "walking"
): Promise<DirectionsResult | null> {
  try {
    const service = await getDirectionsService();
    if (!service) {
      console.warn("Google Maps JS not loaded; cannot fetch directions.");
      return null;
    }

    const response = await service.route({
      origin: { lat: originLat, lng: originLng },
      destination: { lat: destLat, lng: destLng },
      travelMode: mode === "driving" ? "DRIVING" : "WALKING",
    });

    const route = response?.routes?.[0];
    const leg = route?.legs?.[0];
    if (!route || !leg) return null;

    const steps: DirectionStep[] = leg.steps.map((s: any) => ({
      instruction: s.instructions ?? "Continue",
      distance: s.distance?.text ?? "",
      duration: s.duration?.text ?? "",
      distanceValue: s.distance?.value ?? 0,
      durationValue: s.duration?.value ?? 0,
      maneuver: s.maneuver ?? "straight",
      startLocation: ll(s.start_location ?? s.start_point),
      endLocation: ll(s.end_location ?? s.end_point),
    }));

    // Detailed path: join every step's path (hugs the roads like overview=full).
    let path: any[] = [];
    leg.steps.forEach((s: any) => {
      if (Array.isArray(s.path)) path = path.concat(s.path);
    });
    if (path.length === 0) path = route.overview_path ?? [];
    if (path.length === 0) return null;

    const polylinePoints = path.map((p: any) => {
      const { lat, lng } = ll(p);
      return { latitude: lat, longitude: lng };
    });

    return {
      steps,
      totalDistance: leg.distance?.text ?? "",
      totalDuration: leg.duration?.text ?? "",
      totalDistanceValue: leg.distance?.value ?? 0,
      totalDurationValue: leg.duration?.value ?? 0,
      polylinePoints,
    };
  } catch (err) {
    console.log("Fetching directions:", { originLat, originLng, destLat, destLng, mode });
    console.error("fetchDirections (web) error:", err);
    return null;
  }
}

export function getManeuverIcon(maneuver: string): string {
  if (!maneuver) return "↑";
  if (maneuver.includes("turn-right")) return "↱";
  if (maneuver.includes("turn-left")) return "↰";
  if (maneuver.includes("sharp-right")) return "↱";
  if (maneuver.includes("sharp-left")) return "↰";
  if (maneuver.includes("uturn")) return "↩";
  if (maneuver.includes("roundabout")) return "↻";
  if (maneuver.includes("arrive")) return "🏁";
  if (maneuver.includes("merge")) return "⤴";
  if (maneuver.includes("ramp")) return "⤴";
  if (maneuver.includes("fork-right")) return "↗";
  if (maneuver.includes("fork-left")) return "↖";
  return "↑";
}