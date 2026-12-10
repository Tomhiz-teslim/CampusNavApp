// app/legal/[doc].tsx — readable policy page (web + Android).
// Open with router.push("/legal/privacy"), "/legal/terms", etc.
import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { LEGAL_DOCS, type LegalDocId } from "../../lib/legalContent";

export default function LegalDocScreen() {
  const router = useRouter();
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const d = LEGAL_DOCS[(doc as LegalDocId) ?? "privacy"];

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace("/legal" as any);
  }

  if (!d) {
    return (
      <View style={s.container}>
        <Header title="Not found" onBack={goBack} />
        <View style={s.center}>
          <Text style={s.muted}>This document doesn't exist.</Text>
          <TouchableOpacity onPress={() => router.replace("/legal" as any)}>
            <Text style={s.link}>See all policies</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={s.container}>
      <Header title={d.title} onBack={goBack} />
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <View style={s.metaCard}>
          <Text style={s.metaTitle}>{d.title}</Text>
          <Text style={s.metaSub}>Version {d.version}</Text>
        </View>

        {d.sections.map((sec) => (
          <View key={sec.h} style={s.card}>
            <Text style={s.h}>{sec.h}</Text>
            {sec.p.map((para, i) =>
              para.startsWith("• ") ? (
                <View key={i} style={s.bulletRow}>
                  <Text style={s.bulletDot}>•</Text>
                  <Text style={[s.p, s.bulletText]}>{para.slice(2)}</Text>
                </View>
              ) : (
                <Text key={i} style={[s.p, para.startsWith("[") && s.placeholder]}>
                  {para}
                </Text>
              ),
            )}
          </View>
        ))}

        <TouchableOpacity style={s.allBtn} onPress={() => router.push("/legal" as any)}>
          <Text style={s.allBtnText}>View all policies</Text>
        </TouchableOpacity>
        <View style={{ height: 32 }} />
      </ScrollView>
    </View>
  );
}

function Header({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <View style={s.header}>
      <TouchableOpacity onPress={onBack} style={s.backBtn} accessibilityLabel="Back">
        <ChevronLeft size={20} color="#fff" strokeWidth={2.4} />
      </TouchableOpacity>
      <Text style={s.headerTitle} numberOfLines={1}>
        {title}
      </Text>
      <View style={{ width: 36 }} />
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
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { color: "#fff", fontSize: 18, fontWeight: "700", flex: 1, textAlign: "center", marginHorizontal: 8 },
  content: { padding: 16 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  muted: { color: "#888", fontSize: 14 },
  link: { color: "#1a5c38", fontWeight: "700", fontSize: 14 },
  metaCard: {
    backgroundColor: "#EAF6EE",
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    borderLeftWidth: 4,
    borderLeftColor: "#2ECC71",
  },
  metaTitle: { fontSize: 16, fontWeight: "800", color: "#1a5c38" },
  metaSub: { fontSize: 12, color: "#4a7a5c", marginTop: 2 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#f0f0f0",
  },
  h: { fontSize: 15, fontWeight: "800", color: "#1a5c38", marginBottom: 8 },
  p: { fontSize: 14, color: "#333", lineHeight: 21, marginBottom: 8 },
  placeholder: { color: "#9a6700", backgroundColor: "#fff8e1", padding: 6, borderRadius: 6 },
  bulletRow: { flexDirection: "row", alignItems: "flex-start" },
  bulletDot: { fontSize: 14, color: "#2ECC71", width: 16, lineHeight: 21, fontWeight: "900" },
  bulletText: { flex: 1 },
  allBtn: { alignItems: "center", paddingVertical: 14 },
  allBtnText: { color: "#1a5c38", fontWeight: "700", fontSize: 14 },
});