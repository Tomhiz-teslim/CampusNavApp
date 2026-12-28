// components/MapBuilderMap.tsx — the Map Builder works in a web browser only
// (it pulls large amounts of map data). On the phone app this shows a note.
import { Text, View } from "react-native";
import type { MapBuilderMapProps } from "./MapBuilderMap.web";

export type { MapBuilderMapProps };

export default function MapBuilderMap(_p: MapBuilderMapProps) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
      <Text style={{ textAlign: "center", color: "#555" }}>
        Open the Map Builder on a laptop at campusnav.com.ng/map-builder.
      </Text>
    </View>
  );
}