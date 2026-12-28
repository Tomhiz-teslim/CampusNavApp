// components/ComingSoonScreen.tsx — shown for a feature that isn't ready yet
// at the student's university (e.g. shuttle routes outside UNILAG).
import { router } from "expo-router";
import { ChevronLeft, Clock } from "lucide-react-native";
import { ComponentType, ReactNode } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";

export default function ComingSoonScreen({
  title,
  Icon,
  message,
  children,
}: {
  title: string;
  Icon: ComponentType<any>;
  message: string;
  children?: ReactNode;
}) {
  return (
    <View style={s.container}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
          <ChevronLeft size={22} color="#fff" strokeWidth={2.4} />
        </TouchableOpacity>
        <View style={s.titleRow}>
          <View style={s.iconBox}>
            <Icon size={15} color="#fff" strokeWidth={2.2} />
          </View>
          <Text style={s.headerTitle}>{title}</Text>
        </View>
        <View style={{ width: 34 }} />
      </View>
      <ScrollView contentContainerStyle={s.content}>
        <View style={s.card}>
          <View style={s.bigIcon}>
            <Clock size={30} color="#1a5c38" strokeWidth={2.2} />
          </View>
          <Text style={s.soon}>Coming soon</Text>
          <Text style={s.message}>{message}</Text>
        </View>
        {children}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F5" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#1A5C38",
    paddingTop: 56,
    paddingBottom: 16,
    paddingHorizontal: 16,
  },
  backBtn: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 9 },
  iconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { color: "#fff", fontSize: 18, fontWeight: "700" },
  content: { padding: 16, gap: 14 },
  card: { backgroundColor: "#fff", borderRadius: 18, padding: 24, alignItems: "center" },
  bigIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#e8f5ee",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  soon: { fontSize: 18, fontWeight: "800", color: "#1a5c38" },
  message: { fontSize: 14, color: "#555", textAlign: "center", marginTop: 8, lineHeight: 21 },
});