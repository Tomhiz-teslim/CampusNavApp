/// <reference types="google.maps" />
// Web replacement for `react-native-maps` and `react-native-map-clustering`.
// Metro swaps this file in on web only (see metro.config.js), so the mobile
// app keeps using the real native map. It implements just the surface that
// CampusNav uses: MapView (+ imperative animateCamera / animateToRegion /
// fitToCoordinates), Marker, Polyline and PROVIDER_GOOGLE.
import {
  AdvancedMarker,
  AdvancedMarkerAnchorPoint,
  APIProvider,
  Map,
  Pin,
  useMap,
  useMapsLibrary,
} from "@vis.gl/react-google-maps";
import React, { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";

const API_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_KEY ?? "";
// A Map ID is required for advanced markers, tilt and heading.
// Create one (free) in Google Cloud > Map Management; "DEMO_MAP_ID" works for testing.
const MAP_ID = process.env.EXPO_PUBLIC_GOOGLE_MAP_ID || "DEMO_MAP_ID";

export const PROVIDER_GOOGLE = "google";
export const PROVIDER_DEFAULT = null;

type LatLng = { latitude: number; longitude: number };
type Region = LatLng & { latitudeDelta: number; longitudeDelta: number };
type EdgePadding = { top: number; right: number; bottom: number; left: number };

const toLatLng = (c: LatLng) => ({ lat: c.latitude, lng: c.longitude });

function regionToBounds(r: Region) {
  return {
    north: r.latitude + r.latitudeDelta / 2,
    south: r.latitude - r.latitudeDelta / 2,
    east: r.longitude + r.longitudeDelta / 2,
    west: r.longitude - r.longitudeDelta / 2,
  };
}

function makeHandle(map: google.maps.Map) {
  // Smooth camera moves (Google's web map only jumps), so following the
  // user glides like the Google Maps app instead of hopping.
  let frame = 0;
  const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
  const lerpAngle = (a: number, b: number, k: number) => {
    const d = ((b - a + 540) % 360) - 180;
    return (a + d * k + 360) % 360;
  };
  return {
    animateCamera(
      cam: { center?: LatLng; heading?: number; pitch?: number; zoom?: number },
      opts?: { duration?: number },
    ) {
      const target = {
        ...(cam.center ? { center: toLatLng(cam.center) } : {}),
        ...(cam.zoom != null ? { zoom: cam.zoom } : {}),
        ...(cam.heading != null ? { heading: cam.heading } : {}),
        ...(cam.pitch != null ? { tilt: cam.pitch } : {}),
      } as any;
      cancelAnimationFrame(frame);
      const c0 = map.getCenter();
      const duration = Math.max(0, opts?.duration ?? 350);
      if (!c0 || duration === 0) {
        map.moveCamera(target);
        return;
      }
      const from = {
        lat: c0.lat(),
        lng: c0.lng(),
        zoom: map.getZoom() ?? 17,
        heading: map.getHeading() ?? 0,
        tilt: map.getTilt() ?? 0,
      };
      const start = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - start) / duration);
        const t = 1 - Math.pow(1 - k, 3);
        const next: any = {};
        if (target.center)
          next.center = {
            lat: lerp(from.lat, target.center.lat, t),
            lng: lerp(from.lng, target.center.lng, t),
          };
        if (target.zoom != null) next.zoom = lerp(from.zoom, target.zoom, t);
        if (target.heading != null) next.heading = lerpAngle(from.heading, target.heading, t);
        if (target.tilt != null) next.tilt = lerp(from.tilt, target.tilt, t);
        map.moveCamera(next);
        if (k < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    },
    animateToRegion(region: Region, _duration?: number) {
      // Centre + a zoom worked out from the region's size. (fitBounds zooms
      // out to the whole country when the map is hidden or still 0 px wide,
      // e.g. while another screen is on top after changing university.)
      const div = map.getDiv() as HTMLElement | null;
      const w = Math.max(div?.clientWidth || 0, 320);
      const h = Math.max(div?.clientHeight || 0, 320);
      const latDelta = Math.max(region.latitudeDelta || 0, 1e-6);
      const lngDelta = Math.max(region.longitudeDelta || 0, 1e-6);
      const zoom = Math.min(
        Math.log2((w * 360) / (256 * lngDelta)),
        Math.log2((h * 360) / (256 * latDelta)),
      );
      map.moveCamera({
        center: { lat: region.latitude, lng: region.longitude },
        zoom: Math.max(3, Math.min(20, zoom)),
      });
    },
    async getCamera() {
      const c = map.getCenter();
      return {
        center: { latitude: c?.lat() ?? 0, longitude: c?.lng() ?? 0 },
        zoom: map.getZoom() ?? 17,
        heading: map.getHeading() ?? 0,
        pitch: map.getTilt() ?? 0,
      };
    },
    fitToCoordinates(
      coords: LatLng[],
      opts?: { edgePadding?: EdgePadding; animated?: boolean },
    ) {
      if (!coords?.length) return;
      const bounds = new google.maps.LatLngBounds();
      coords.forEach((c) => bounds.extend(toLatLng(c)));
      map.fitBounds(bounds, opts?.edgePadding ?? 40);
    },
  };
}

function MapBridge(props: any) {
  const map = useMap();
  const places = useMapsLibrary("places");
  const propsRef = useRef(props);
  propsRef.current = props;
  const initialised = useRef(false);

  // Hand the imperative API to the screen (same shape as native `mapRef`).
  useEffect(() => {
    if (!map) return;
    const handle = makeHandle(map);
    propsRef.current.mapRef?.(handle);
    propsRef.current.onMapReady?.();
    if (!initialised.current && propsRef.current.initialRegion) {
      initialised.current = true;
      handle.animateToRegion(propsRef.current.initialRegion);
    }
  }, [map]);

  // Google POI taps -> native-style onPoiClick event.
  useEffect(() => {
    if (!map) return;
    const l = map.addListener("click", (ev: any) => {
      const latLng = ev.latLng;
      if (!latLng) return;
      const coordinate = { latitude: latLng.lat(), longitude: latLng.lng() };
      if (ev.placeId) {
        ev.stop?.();
        const fire = (name: string) =>
          propsRef.current.onPoiClick?.({
            nativeEvent: { coordinate, name, placeId: ev.placeId },
          });
        if (places) {
          new places.PlacesService(map).getDetails(
            { placeId: ev.placeId, fields: ["name"] },
            (r: any) => fire(r?.name || "Place"),
          );
        } else {
          fire("Place");
        }
      } else {
        propsRef.current.onPress?.({ nativeEvent: { coordinate } });
      }
    });
    const d = map.addListener("drag", () => propsRef.current.onPanDrag?.());
    const i = map.addListener("idle", () => propsRef.current.onRegionChangeComplete?.());
    return () => {
      l.remove();
      d.remove();
      i.remove();
    };
  }, [map, places]);

  return null;
}

export default function MapView(props: any) {
  const { style, children, pointerEvents } = props;

  if (!API_KEY) {
    return (
      <View style={[style, { alignItems: "center", justifyContent: "center", backgroundColor: "#e8f0e8" }]}>
        <Text style={{ color: "#1a5c38", fontWeight: "700" }}>Map unavailable</Text>
        <Text style={{ color: "#666", marginTop: 4, fontSize: 12 }}>
          Set EXPO_PUBLIC_GOOGLE_MAPS_WEB_KEY to enable the Google Map.
        </Text>
      </View>
    );
  }

  const r: Region | undefined = props.initialRegion;
  return (
    <View style={[{ overflow: "hidden" }, style]} pointerEvents={pointerEvents}>
      <APIProvider apiKey={API_KEY} libraries={["places", "marker"]}>
        <Map
          mapId={MAP_ID}
          style={{ width: "100%", height: "100%" }}
          defaultCenter={r ? { lat: r.latitude, lng: r.longitude } : { lat: 6.517, lng: 3.393 }}
          defaultZoom={17}
          gestureHandling="greedy"
          disableDefaultUI
          zoomControl
          clickableIcons={props.showsPointsOfInterest !== false}
        >
          <MapBridge {...props} />
          {children}
        </Map>
      </APIProvider>
    </View>
  );
}

export function Marker({ coordinate, anchor, rotation, onPress, children }: any) {
  if (!coordinate) return null;
  const centered = anchor && anchor.y === 0.5;
  return (
    <AdvancedMarker
      position={toLatLng(coordinate)}
      onClick={onPress}
      anchorPoint={
        centered ? AdvancedMarkerAnchorPoint.CENTER : AdvancedMarkerAnchorPoint.BOTTOM_CENTER
      }
    >
      {children ? (
        <View
          style={{
            alignItems: "center",
            transform: rotation ? [{ rotate: `${rotation}deg` }] : undefined,
          }}
        >
          {children}
        </View>
      ) : (
        <Pin background="#1a5c38" borderColor="#0f3d24" glyphColor="#fff" />
      )}
    </AdvancedMarker>
  );
}

export function Polyline({ coordinates, strokeColor = "#1A73E8", strokeWidth = 4 }: any) {
  const map = useMap();
  const lineRef = useRef<google.maps.Polyline | null>(null);
  const [, force] = useState(0);

  useEffect(() => {
    if (!map) return;
    lineRef.current = new google.maps.Polyline({ map, clickable: false });
    force((n) => n + 1);
    return () => {
      lineRef.current?.setMap(null);
      lineRef.current = null;
    };
  }, [map]);

  useEffect(() => {
    lineRef.current?.setOptions({
      path: (coordinates ?? []).map(toLatLng),
      strokeColor,
      strokeWeight: strokeWidth,
      strokeOpacity: 1,
    });
  }, [coordinates, strokeColor, strokeWidth]);

  return null;
}

export const Callout = () => null;
