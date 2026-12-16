import {
  BookOpen,
  Building2,
  Dumbbell,
  GraduationCap,
  Home,
  Stethoscope,
  Utensils,
} from "lucide-react-native";
import React from "react";
import { Image, Platform, StyleSheet, Text, View } from "react-native";
import { Marker } from "react-native-maps";
import { CATEGORY_COLORS } from "../lib/campusData";

export const CATEGORY_ICON: Record<string, React.ComponentType<any>> = {
  faculty: GraduationCap,
  hostel: Home,
  admin: Building2,
  food: Utensils,
  library: BookOpen,
  medical: Stethoscope,
  sport: Dumbbell,
};

export function BuildingMarker({
  building,
  isSelected,
  onPress,
}: {
  building: any;
  isSelected?: boolean;
  onPress: () => void;
}) {
  const colors = CATEGORY_COLORS[building.category] || CATEGORY_COLORS.admin;
  const Icon = CATEGORY_ICON[building.category] || Building2;
  return (
    <Marker
      coordinate={{
        latitude: building.latitude,
        longitude: building.longitude,
      }}
      onPress={onPress}
      anchor={{ x: 0.5, y: 1 }}
      tracksViewChanges={false}
    >
      <View style={mStyles.pinWrap}>
        {isSelected && <View style={mStyles.pinHalo} />}
        <View
          style={[
            mStyles.pin,
            { backgroundColor: colors.pin, borderColor: colors.dot },
            isSelected && mStyles.pinSelected,
          ]}
        >
          <Icon size={14} color="#fff" strokeWidth={2.4} />
        </View>
      </View>
      <View style={[mStyles.pinTail, { borderTopColor: colors.pin }]} />
    </Marker>
  );
}

type LatLng = { latitude: number; longitude: number };
export type FriendGroup = {
  key: string;
  center: LatLng;
  spread: boolean; // zoomed right in: show each friend, fanned out
  members: { friend: any; at: LatLng }[];
};

/**
 * Puts friends who would overlap on screen into groups. Zoomed out they show
 * as one bubble; zoomed right in (same building) they fan out in a circle.
 */
export function groupFriends(friends: any[], zoom: number): FriendGroup[] {
  const valid = friends.filter(
    (f) => typeof f.latitude === "number" && typeof f.longitude === "number",
  );
  if (!valid.length) return [];
  const lat0 = valid[0].latitude;
  const mPerPx =
    (156543.03392 * Math.cos((lat0 * Math.PI) / 180)) / Math.pow(2, zoom);
  const mPerDegLat = 111320;
  const mPerDegLng = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const dist = (a: LatLng, b: LatLng) =>
    Math.hypot(
      (a.latitude - b.latitude) * mPerDegLat,
      (a.longitude - b.longitude) * mPerDegLng,
    );
  const near = 64 * mPerPx; // pins (with labels) closer than ~64px overlap

  // Online friends first, so they lead their group.
  const sorted = [...valid].sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0),
  );
  const groups: { center: LatLng; list: any[] }[] = [];
  for (const f of sorted) {
    const g = groups.find((x) => dist(x.center, f) < near);
    if (g) {
      g.list.push(f);
      const n = g.list.length;
      g.center = {
        latitude: g.center.latitude + (f.latitude - g.center.latitude) / n,
        longitude: g.center.longitude + (f.longitude - g.center.longitude) / n,
      };
    } else {
      groups.push({ center: { latitude: f.latitude, longitude: f.longitude }, list: [f] });
    }
  }

  const spread = zoom >= 19;
  return groups.map((g) => {
    const n = g.list.length;
    const members =
      n > 1 && spread
        ? g.list.map((f, i) => {
            // Fan out around the group's centre, far enough apart to read.
            const rPx = Math.max(58, n * 22);
            const ang = (2 * Math.PI * i) / n - Math.PI / 2;
            return {
              friend: f,
              at: {
                latitude: g.center.latitude + (Math.sin(-ang) * rPx * mPerPx) / mPerDegLat,
                longitude: g.center.longitude + (Math.cos(ang) * rPx * mPerPx) / mPerDegLng,
              },
            };
          })
        : g.list.map((f) => ({
            friend: f,
            at: { latitude: f.latitude, longitude: f.longitude },
          }));
    return {
      key: "fg-" + g.list.map((f) => f.uid).join("-"),
      center: g.center,
      spread,
      members,
    };
  });
}

/** Several friends in one spot: overlapping photos + how many. */
export function FriendGroupMarker({
  friends,
  photos,
  coordinate,
  onPress,
}: {
  friends: any[];
  photos: Record<string, string | null | undefined>;
  coordinate: LatLng;
  onPress?: () => void;
}) {
  const [tracks, setTracks] = React.useState(Platform.OS === "android");
  // One clear photo (someone with a picture first) + how many are there.
  const lead = friends.find((f) => photos[f.uid]) || friends[0];
  const leadPhoto = photos[lead?.uid];
  const anyOnline = friends.some(
    (f) => Date.now() - (f.updatedAt || 0) <= 5 * 60 * 1000,
  );
  const color = anyOnline ? "#0891B2" : "#64748B";
  React.useEffect(() => {
    if (Platform.OS !== "android") return;
    const t = setTimeout(() => setTracks(false), 600);
    return () => clearTimeout(t);
  }, [friends.length]);

  return (
    <Marker
      coordinate={coordinate}
      anchor={{ x: 0.5, y: 1 }}
      tracksViewChanges={tracks}
      onPress={onPress}
      {...({ cluster: false } as any)}
    >
      <View style={{ alignItems: "center", paddingTop: 6, paddingRight: 8 }}>
        <View>
          {/* soft "stack" behind, so it reads as several people */}
          <View style={[mStyles.groupBack, { backgroundColor: color }]} />
          <View style={[mStyles.groupAvatar, { backgroundColor: color }]}>
            {leadPhoto ? (
              <Image
                source={{ uri: `data:image/jpeg;base64,${leadPhoto}` }}
                style={mStyles.groupPhoto}
              />
            ) : (
              <Text style={[mStyles.friendInitial, { fontSize: 18 }]}>
                {(lead?.name || "?")[0].toUpperCase()}
              </Text>
            )}
          </View>
          <View style={mStyles.groupCount}>
            <Text style={mStyles.groupCountText}>{friends.length}</Text>
          </View>
        </View>
        <View style={[mStyles.friendTail, { borderTopColor: color }]} />
        <View style={[mStyles.friendLabel, { backgroundColor: color }]}>
          <Text style={mStyles.friendLabelText}>
            {(lead?.name || "Friend").split(" ")[0]} +{friends.length - 1}
          </Text>
        </View>
      </View>
    </Marker>
  );
}

export function FriendMarker({
  friend,
  photo,
  at,
}: {
  friend: any;
  photo?: string | null;
  at?: LatLng;
}) {
  const [tracks, setTracks] = React.useState(Platform.OS === "android");
  // Not updated for 5+ minutes = offline: grey pin left where they were last seen.
  const sinceMs = Date.now() - (friend.updatedAt || 0);
  const offline = sinceMs > 5 * 60 * 1000;
  const mins = Math.max(1, Math.round(sinceMs / 60000));
  const ago = mins < 60 ? `${mins}m ago` : mins < 1440 ? `${Math.round(mins / 60)}h ago` : `${Math.round(mins / 1440)}d ago`;

  React.useEffect(() => {
    if (Platform.OS !== "android") return;
    const t = setTimeout(() => setTracks(false), 600);
    return () => clearTimeout(t);
  }, [photo]);

  return (
    <Marker
      coordinate={at ?? { latitude: friend.latitude, longitude: friend.longitude }}
      anchor={{ x: 0.5, y: 1 }}
      tracksViewChanges={tracks}
      {...({ cluster: false } as any)}
    >
      <View style={[mStyles.friendPin, offline && { backgroundColor: "#94A3B8" }]}>
        {photo ? (
          <Image
            source={{ uri: `data:image/jpeg;base64,${photo}` }}
            style={mStyles.friendPhoto}
          />
        ) : (
          <Text style={mStyles.friendInitial}>
            {(friend.name || "?")[0].toUpperCase()}
          </Text>
        )}
      </View>
      <View style={mStyles.friendTail} />
      <View style={[mStyles.friendLabel, offline && { backgroundColor: "#64748B" }]}>
        <Text style={mStyles.friendLabelText}>
          {friend.name?.split(" ")[0]}
        </Text>
      </View>
    </Marker>
  );
}

export const mStyles = StyleSheet.create({
  pinWrap: {
    width: 28,
    height: 28,
    justifyContent: "center",
    alignItems: "center",
  },
  pinHalo: {
    position: "absolute",
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(26,92,56,0.18)",
    borderWidth: 1.5,
    borderColor: "rgba(26,92,56,0.35)",
  },
  pinSelected: {
    transform: [{ scale: 1.15 }],
  },
  pin: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2.5,
  },
  emoji: { fontSize: 12 },
  pinTail: {
    width: 0,
    height: 0,
    borderLeftWidth: 4,
    borderRightWidth: 4,
    borderTopWidth: 7,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    alignSelf: "center",
    marginTop: -1,
  },
  friendPin: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#0891B2",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 3,
    borderColor: "#fff",
  },
  friendInitial: { fontSize: 16, fontWeight: "700", color: "#fff" },
  friendPhoto: { width: 32, height: 32, borderRadius: 16 },
  friendTail: {
    width: 0,
    height: 0,
    borderLeftWidth: 5,
    borderRightWidth: 5,
    borderTopWidth: 8,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderTopColor: "#0891B2",
    alignSelf: "center",
    marginTop: -1,
  },
  friendLabel: {
    backgroundColor: "#0891B2",
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 2,
    marginTop: 2,
    alignSelf: "center",
  },
  friendLabelText: { fontSize: 10, color: "#fff", fontWeight: "700" },
  groupAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 3,
    borderColor: "#fff",
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  groupBack: {
    position: "absolute",
    top: -5,
    left: 5,
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 3,
    borderColor: "#fff",
    opacity: 0.55,
  },
  groupPhoto: { width: 40, height: 40, borderRadius: 20 },
  groupCount: {
    position: "absolute",
    top: -6,
    right: -8,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 5,
    backgroundColor: "#FFD43B",
    borderWidth: 2,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  groupCountText: { color: "#0f2e1d", fontSize: 11, fontWeight: "900" },
});
