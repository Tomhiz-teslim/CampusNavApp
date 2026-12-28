/// <reference types="google.maps" />
// components/MapBuilderMap.web.tsx — the Map Builder's map (web only).
// Draws the campus outline and every draft (building outline or dot) with
// Google's Data layer, which handles thousands of shapes smoothly. Colours
// show each place's status. Satellite is for looking only: nothing is copied
// from Google.
import { APIProvider, Map, useMap } from "@vis.gl/react-google-maps";
import { useEffect, useRef } from "react";
import { Text, View } from "react-native";
import type { Draft, LatLngPair } from "../lib/mapBuilder";
import { STATUS_COLOR } from "../lib/mapBuilder";

const API_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_KEY ?? "";
const MAP_ID = process.env.EXPO_PUBLIC_GOOGLE_MAP_ID || "DEMO_MAP_ID";

export type MapBuilderMapProps = {
  centre: { latitude: number; longitude: number };
  outline: LatLngPair[] | null;
  previewOutline?: LatLngPair[] | null;
  drafts: Draft[];
  selectedId: string | null;
  satellite: boolean;
  /** Change this number to zoom the map to the outline again. */
  fitKey: number;
  onSelect: (id: string) => void;
  onMapClick: (lat: number, lng: number) => void;
};

const ring = (r: LatLngPair[]) => {
  const c = r.map(([a, b]) => [b, a]);
  if (c.length && (c[0][0] !== c[c.length - 1][0] || c[0][1] !== c[c.length - 1][1])) c.push(c[0]);
  return c;
};

function Layers(p: MapBuilderMapProps) {
  const map = useMap();
  const outlineLayer = useRef<google.maps.Data | null>(null);
  const draftLayer = useRef<google.maps.Data | null>(null);
  const propsRef = useRef(p);
  propsRef.current = p;

  // Create the two layers once.
  useEffect(() => {
    if (!map) return;
    const o = new google.maps.Data({ map });
    o.setStyle((f) => ({
      clickable: false,
      fillColor: f.getProperty("preview") ? "#F59E0B" : "#1a5c38",
      fillOpacity: 0.04,
      strokeColor: f.getProperty("preview") ? "#F59E0B" : "#1a5c38",
      strokeWeight: 3,
    }));
    const d = new google.maps.Data({ map });
    d.addListener("click", (e: google.maps.Data.MouseEvent) => {
      const id = e.feature.getProperty("id");
      if (typeof id === "string") propsRef.current.onSelect(id);
    });
    const c = map.addListener("click", (e: google.maps.MapMouseEvent) => {
      if (e.latLng) propsRef.current.onMapClick(e.latLng.lat(), e.latLng.lng());
    });
    outlineLayer.current = o;
    draftLayer.current = d;
    return () => {
      c.remove();
      o.setMap(null);
      d.setMap(null);
    };
  }, [map]);

  // Satellite (view only) or normal map.
  useEffect(() => {
    map?.setMapTypeId(p.satellite ? "hybrid" : "roadmap");
  }, [map, p.satellite]);

  // Outline(s).
  useEffect(() => {
    const o = outlineLayer.current;
    if (!o) return;
    o.forEach((f) => o.remove(f));
    const feats: any[] = [];
    if (p.outline && p.outline.length >= 3)
      feats.push({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring(p.outline)] } });
    if (p.previewOutline && p.previewOutline.length >= 3)
      feats.push({
        type: "Feature",
        properties: { preview: true },
        geometry: { type: "Polygon", coordinates: [ring(p.previewOutline)] },
      });
    if (feats.length) o.addGeoJson({ type: "FeatureCollection", features: feats });
  }, [map, p.outline, p.previewOutline]);

  // Drafts: building outlines where known, otherwise dots.
  useEffect(() => {
    const d = draftLayer.current;
    if (!d) return;
    d.forEach((f) => d.remove(f));
    d.addGeoJson({
      type: "FeatureCollection",
      features: p.drafts.map((x) => ({
        type: "Feature",
        properties: { id: x.id, status: x.status, named: !!x.name },
        geometry:
          x.footprint && x.footprint.length >= 3
            ? { type: "Polygon", coordinates: [ring(x.footprint)] }
            : { type: "Point", coordinates: [x.lng, x.lat] },
      })),
    });
  }, [map, p.drafts]);

  // Colours (and the selected one highlighted).
  useEffect(() => {
    const d = draftLayer.current;
    if (!d) return;
    d.setStyle((f) => {
      const sel = f.getProperty("id") === p.selectedId;
      const col = STATUS_COLOR[f.getProperty("status") as keyof typeof STATUS_COLOR] || "#999";
      return {
        fillColor: sel ? "#e11d48" : col,
        fillOpacity: sel ? 0.65 : f.getProperty("named") ? 0.45 : 0.25,
        strokeColor: sel ? "#e11d48" : col,
        strokeWeight: sel ? 3 : 1,
        zIndex: sel ? 10 : 1,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: sel ? 8 : 5,
          fillColor: sel ? "#e11d48" : col,
          fillOpacity: 1,
          strokeColor: "#fff",
          strokeWeight: 1.5,
        },
      };
    });
  }, [map, p.selectedId, p.drafts]);

  // Zoom to the outline (or the centre) when asked.
  useEffect(() => {
    if (!map) return;
    const r = p.previewOutline?.length ? p.previewOutline : p.outline;
    if (r && r.length >= 3) {
      const b = new google.maps.LatLngBounds();
      r.forEach(([a, c]) => b.extend({ lat: a, lng: c }));
      map.fitBounds(b, 30);
    } else {
      map.setCenter({ lat: p.centre.latitude, lng: p.centre.longitude });
      map.setZoom(15);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, p.fitKey]);

  // Pan to the selected place.
  useEffect(() => {
    if (!map || !p.selectedId) return;
    const x = p.drafts.find((d) => d.id === p.selectedId);
    if (x) map.panTo({ lat: x.lat, lng: x.lng });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, p.selectedId]);

  return null;
}

export default function MapBuilderMap(p: MapBuilderMapProps) {
  if (!API_KEY) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <Text>Set EXPO_PUBLIC_GOOGLE_MAPS_WEB_KEY to show the map.</Text>
      </View>
    );
  }
  return (
    <View style={{ flex: 1, minHeight: 420 }}>
      <APIProvider apiKey={API_KEY}>
        <Map
          mapId={MAP_ID}
          style={{ width: "100%", height: "100%" }}
          defaultCenter={{ lat: p.centre.latitude, lng: p.centre.longitude }}
          defaultZoom={15}
          gestureHandling="greedy"
          clickableIcons={false}
          disableDefaultUI
          zoomControl
        >
          <Layers {...p} />
        </Map>
      </APIProvider>
    </View>
  );
}