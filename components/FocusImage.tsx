// components/FocusImage.tsx — a cropped photo that keeps the TOP of the
// picture (people's faces) in view instead of cutting from the middle.
import { createElement } from "react";
import { Image, Platform, StyleSheet } from "react-native";

export function FocusImage({ uri, style }: { uri: string; style?: any }) {
  if (Platform.OS === "web") {
    const flat = (StyleSheet.flatten(style) || {}) as any;
    return createElement("img", {
      src: uri,
      alt: "",
      loading: "lazy",
      style: {
        ...flat,
        display: "block",
        objectFit: "cover",
        objectPosition: "50% 20%",
      },
    });
  }
  return <Image source={{ uri }} style={style} resizeMode="cover" />;
}