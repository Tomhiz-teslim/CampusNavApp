// app/legal/index.tsx — "Legal & Privacy" hub reachable from the login,
// register, account, settings, about and help screens, and the web footer.
import { useRouter } from "expo-router";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Copyright,
  FileText,
  Navigation,
  ShieldCheck,
  Store,
  Users,
} from "lucide-react-native";
import type { ComponentType } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { UNILAG_DISCLAIMER } from "../../lib/legal";
import { LEGAL_DOC_ORDER, LEGAL_DOCS, type LegalDocId } from "../../lib/legalContent";

const ICONS: Record<LegalDocId, ComponentType<any>> = {
  privacy: ShieldCheck,
  terms: FileText,
  community: Users,
  provider: Store,
  disclaimer: Navigation,
  copyright: Copyright,
};

export default function LegalHub() {
  const router = useRouter();
  return (
    <View style={s.container}>
      <View style={s.header}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/home"))}
          style={s.backBtn}
          accessibilityLabel="Back"
        >
          <ChevronLeft size={20} color="#fff" strokeWidth={2.4} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Legal & Privacy</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <View style={s.intro}>
          <BookOpen size={20} color="#1a5c38" strokeWidth={2.2} />
          <Text style={s.introText}>
            Plain-language policies explaining how CampusNav works, what we do with your data, and
            how we keep the community safe.
          </Text>
        </View>

        <View style={s.card}>
          {LEGAL_DOC_ORDER.map((id, idx) => {
            const d = LEGAL_DOCS[id];
            const Icon = ICONS[id];
            return (
              <TouchableOpacity
                key={id}
                style={[s.row, idx === LEGAL_DOC_ORDER.length - 1 && { borderBottomWidth: 0 }]}
                onPress={() => router.push(`/legal/${id}` as any)}
                activeOpacity={0.7}
              >
                <View style={s.iconWrap}>
                  <Icon size={18} color="#1a5c38" strokeWidth={2.2} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.rowLabel}>{d.title}</Text>
                  <Text style={s.rowSub}>{d.short}</Text>
                </View>
                <ChevronRight size={18} color="#ccc" strokeWidth={2.2} />
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={s.disclaimer}>{UNILAG_DISCLAIMER}</Text>
        <View style={{ height: 32 }} />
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
    paddingBottom: 22,
    paddingHorizontal: 16,
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.16)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { color: "#fff", fontSize: 20, fontWeight: "800" },
  content: { padding: 16, width: "100%", maxWidth: 680, alignSelf: "center" },
  intro: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
    backgroundColor: "#EAF6EE",
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#d3ebdc",
  },
  introText: { flex: 1, fontSize: 13.5, color: "#2d4a39", lineHeight: 20 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 18,
    shadowColor: "#0f2e1d",
    shadowOpacity: 0.06,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
    paddingHorizontal: 6,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 15,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f4f2",
  },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "#EAF6EE",
    alignItems: "center",
    justifyContent: "center",
  },
  rowLabel: { fontSize: 15, fontWeight: "800", color: "#1f2937" },
  rowSub: { fontSize: 12.5, color: "#7b8a82", marginTop: 3, lineHeight: 17 },
  disclaimer: { fontSize: 12, color: "#8a978f", lineHeight: 18, marginTop: 20, textAlign: "center", paddingHorizontal: 10 },
});

// Previous styles (no longer used — safe to delete)
const sOld = StyleSheet.create({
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
  headerTitle: { color: "#fff", fontSize: 20, fontWeight: "700" },
  content: { padding: 16 },
  intro: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    backgroundColor: "#EAF6EE",
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
  },
  introText: { flex: 1, fontSize: 13, color: "#2d4a39", lineHeight: 19 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#f0f0f0",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#f3f3f3",
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#EAF6EE",
    alignItems: "center",
    justifyContent: "center",
  },
  rowLabel: { fontSize: 15, fontWeight: "700", color: "#222" },
  rowSub: { fontSize: 12, color: "#888", marginTop: 2 },
  disclaimer: { fontSize: 12, color: "#888", lineHeight: 18, marginTop: 18, textAlign: "center" },
});