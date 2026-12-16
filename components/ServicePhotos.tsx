import { useEffect, useState } from "react";
import {
  ActivityIndicator, Alert, FlatList, Image, ScrollView, StyleSheet,
  Text, TouchableOpacity, useWindowDimensions, View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ImagePlus, X } from "lucide-react-native";
import { GREEN, GREEN_TINT } from "../lib/serviceShared";
import { uploadImage } from "../lib/uploadImage";

const MAX_PHOTOS = 5;

export function PhotoPicker({
  photos,
  onChange,
  onUploadingChange,
}: {
  photos: string[];
  onChange: (photos: string[]) => void;
  onUploadingChange?: (busy: boolean) => void;
}) {
  const [uploading, setUploading] = useState(0);

  useEffect(() => {
    onUploadingChange?.(uploading > 0);
  }, [uploading]);

  async function pick() {
    const remaining = MAX_PHOTOS - photos.length;
    if (remaining <= 0 || uploading) return;

    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission needed", "Allow photo access to add service images.");
      return;
    }

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      quality: 0.6,
    });
    if (res.canceled) return;

    setUploading(res.assets.length);
    try {
      const urls = await Promise.all(res.assets.map((a) => uploadImage(a.uri)));
      onChange([...photos, ...urls]);
    } catch (e: any) {
      Alert.alert("Upload failed", e?.message || "Check your connection and try again.");
    } finally {
      setUploading(0);
    }
  }

  function remove(url: string) {
    onChange(photos.filter((p) => p !== url));
  }

  function makeCover(url: string) {
    onChange([url, ...photos.filter((p) => p !== url)]);
  }

  return (
    <View>
      <Text style={pStyles.label}>PHOTOS ({photos.length}/{MAX_PHOTOS})</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
        {photos.map((url, i) => (
          <TouchableOpacity key={url} activeOpacity={0.9} onPress={() => makeCover(url)}>
            <Image source={{ uri: url }} style={pStyles.thumb} />
            {i === 0 && (
              <View style={pStyles.coverBadge}>
                <Text style={pStyles.coverText}>Cover</Text>
              </View>
            )}
            <TouchableOpacity style={pStyles.removeBtn} onPress={() => remove(url)} hitSlop={8}>
              <X size={12} color="#fff" strokeWidth={3} />
            </TouchableOpacity>
          </TouchableOpacity>
        ))}

        {Array.from({ length: uploading }).map((_, i) => (
          <View key={`u${i}`} style={[pStyles.thumb, pStyles.center]}>
            <ActivityIndicator color={GREEN} />
          </View>
        ))}

        {photos.length + uploading < MAX_PHOTOS && (
          <TouchableOpacity style={[pStyles.thumb, pStyles.add, pStyles.center]} onPress={pick}>
            <ImagePlus size={24} color={GREEN} strokeWidth={2} />
            <Text style={pStyles.addText}>Add</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
      <Text style={pStyles.hint}>Tap a photo to make it the cover.</Text>
    </View>
  );
}

/** Photo height that suits the screen: ~4:5 on phones, capped on tablets/laptops. */
export function heroHeightFor(width: number) {
  return Math.round(Math.min(Math.max(width * 0.8, 260), 560));
}

export function PhotoCarousel({ photos, height }: { photos: string[]; height?: number }) {
  const { width: winW } = useWindowDimensions();
  // Use the space the carousel actually gets (not the whole window), so it
  // fits phones, tablets, laptops and rotated screens.
  const [boxW, setBoxW] = useState(0);
  const width = boxW || winW;
  const h = height ?? heroHeightFor(width);
  const [index, setIndex] = useState(0);

  return (
    <View
      style={{ width: "100%", height: h }}
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width);
        if (w && w !== boxW) setBoxW(w);
      }}
    >
      <FlatList
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        data={photos}
        keyExtractor={(u, i) => u + i}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        extraData={width}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item }) => (
          // Whole photo, never cropped (no cut-off heads). A blurred copy
          // fills the space around it so it still looks full.
          <View style={{ width, height: h, overflow: "hidden", backgroundColor: "#1b1f1c" }}>
            <Image
              source={{ uri: item }}
              style={{ position: "absolute", top: -20, left: -20, right: -20, bottom: -20, opacity: 0.55 }}
              resizeMode="cover"
              blurRadius={25}
            />
            <Image source={{ uri: item }} style={{ width, height: h }} resizeMode="contain" />
          </View>
        )}
      />
      {photos.length > 1 && (
        <View style={pStyles.dots}>
          {photos.map((_, i) => (
            <View key={i} style={[pStyles.dot, i === index && pStyles.dotActive]} />
          ))}
        </View>
      )}
    </View>
  );
}

const pStyles = StyleSheet.create({
  label: { fontSize: 12, fontWeight: "700", color: "#9aa39a", letterSpacing: 0.8, marginBottom: 10 },
  thumb: { width: 92, height: 92, borderRadius: 14, backgroundColor: GREEN_TINT },
  center: { alignItems: "center", justifyContent: "center" },
  add: { borderWidth: 1.5, borderColor: GREEN, borderStyle: "dashed", backgroundColor: "#fff" },
  addText: { fontSize: 12, fontWeight: "600", color: GREEN, marginTop: 4 },
  coverBadge: {
    position: "absolute", bottom: 6, left: 6, backgroundColor: GREEN,
    borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2,
  },
  coverText: { color: "#fff", fontSize: 10, fontWeight: "700" },
  removeBtn: {
    position: "absolute", top: 5, right: 5, width: 20, height: 20, borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center",
  },
  hint: { fontSize: 11.5, color: "#9aa39a", marginTop: 8 },
  dots: {
    position: "absolute", bottom: 12, right: 14, flexDirection: "row", gap: 5,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.5)" },
  dotActive: { backgroundColor: "#fff", width: 16 },
});