// app/choose-university.tsx — pick your university (and campus).
//
// Shown once right after a new account is created, and again from
// Settings → Change university (app/change-university.tsx, mode="change").
// Saving writes users/{uid}/universityId, campusId and university (the name,
// kept for older code) and clears users/{uid}/needsUniversity, which is what
// app/_layout.tsx checks to send new accounts here.
import { router } from "expo-router";
import { ref, update } from "firebase/database";
import { Check, ChevronLeft, GraduationCap } from "lucide-react-native";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { auth, database } from "../lib/firebase";
import { syncPublicProfile } from "../lib/privacy";
import { useMyUniversity } from "../lib/myUniversity";
import { applyCampusConfig, useCampusConfigs } from "../lib/campusLive";
import {
  COVERAGE_LABEL,
  Coverage,
  getUniversity,
  UNIVERSITIES,
  UniversityId,
} from "../lib/universities";

const COVERAGE_COLORS: Record<Coverage, { bg: string; fg: string }> = {
  available: { bg: "#e3f5ea", fg: "#1a5c38" },
  limited: { bg: "#fff4dc", fg: "#9a6a00" },
  mapping: { bg: "#eef1f6", fg: "#475569" },
  coming_soon: { bg: "#f1f1f1", fg: "#777" },
};

export default function ChooseUniversityScreen({
  mode = "first",
}: {
  mode?: "first" | "change";
}) {
  const changing = mode === "change";
  const mine = useMyUniversity();
  // Live status badges ("Available", "Mapping in progress") from the database.
  const configs = useCampusConfigs();
  const [selected, setSelected] = useState<UniversityId | null>(
    changing ? mine.university.id : "unilag",
  );
  const [campusId, setCampusId] = useState<string | null>(
    changing ? mine.campus.id : null,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const uni = selected ? getUniversity(selected) : null;
  const campus =
    uni?.campuses.find((c) => c.id === campusId) || uni?.campuses[0] || null;
  const unchanged =
    changing &&
    selected === mine.university.id &&
    campus?.id === mine.campus.id;

  async function doSave() {
    const user = auth.currentUser;
    if (!user || !uni || !campus) return;
    setSaving(true);
    setError("");
    try {
      await update(ref(database, `users/${user.uid}`), {
        universityId: uni.id,
        campusId: campus.id,
        university: uni.name,
        needsUniversity: null,
      });
      // Friends searching for this user see the new school straight away.
      syncPublicProfile(user.uid);
      if (changing) router.back();
      else router.replace("/home");
    } catch (e: any) {
      setError(e?.message || "Couldn't save. Check your connection and try again.");
      setSaving(false);
    }
  }

  function save() {
    if (!uni || !campus || unchanged) return;
    if (!changing) {
      doSave();
      return;
    }
    Alert.alert(
      "Change university?",
      `CampusNav will switch to ${uni.name}. You'll see its map, places, events and marketplace instead of ${mine.university.shortName}'s. Your friends and chats stay the same.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Change", onPress: doSave },
      ],
    );
  }

  return (
    <View style={s.container}>
      {changing ? (
        <TouchableOpacity
          style={s.back}
          onPress={() => router.back()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <ChevronLeft size={24} color="#1a5c38" strokeWidth={2.4} />
        </TouchableOpacity>
      ) : null}
      <ScrollView contentContainerStyle={s.content}>
        <View style={s.iconCircle}>
          <GraduationCap size={32} color="#fff" strokeWidth={2.2} />
        </View>
        <Text style={s.title}>
          {changing ? "Change university" : "Choose your university"}
        </Text>
        <Text style={s.sub}>
          {changing
            ? "Pick the campus you want CampusNav to show."
            : "We'll set up CampusNav for your campus."}
        </Text>

        {UNIVERSITIES.map((u0) => {
          const u = applyCampusConfig(u0, configs[u0.id]);
          const on = selected === u.id;
          const c = COVERAGE_COLORS[u.coverage];
          return (
            <View key={u.id}>
              <TouchableOpacity
                style={[s.option, on && s.optionOn]}
                onPress={() => {
                  setSelected(u.id);
                  setCampusId(null);
                }}
                activeOpacity={0.85}
              >
                <View style={[s.badge, on && s.badgeOn]}>
                  <Text
                    style={[s.badgeText, on && { color: "#fff" }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {u.shortName.slice(0, 4).toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.optionName}>{u.name}</Text>
                  <View style={s.metaRow}>
                    <Text style={s.optionSub}>
                      {u.campuses[0].town}, {u.state}
                    </Text>
                    <View style={[s.pill, { backgroundColor: c.bg }]}>
                      <Text style={[s.pillText, { color: c.fg }]}>
                        {COVERAGE_LABEL[u.coverage]}
                      </Text>
                    </View>
                  </View>
                </View>
                <View style={[s.radio, on && s.radioOn]}>
                  {on ? <Check size={14} color="#fff" strokeWidth={3} /> : null}
                </View>
              </TouchableOpacity>

              {/* Campus choice, only for universities with more than one. */}
              {on && u.campuses.length > 1 ? (
                <View style={s.campusBox}>
                  <Text style={s.campusLabel}>Which campus?</Text>
                  <View style={s.campusRow}>
                    {u.campuses.map((cp) => {
                      const cOn = (campus?.id || u.campuses[0].id) === cp.id;
                      return (
                        <TouchableOpacity
                          key={cp.id}
                          style={[s.campusChip, cOn && s.campusChipOn]}
                          onPress={() => setCampusId(cp.id)}
                        >
                          <Text
                            style={[s.campusChipText, cOn && { color: "#fff" }]}
                          >
                            {cp.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {on && u.coverage !== "available" ? (
                <Text style={s.note}>
                  {u.shortName} is still being mapped. You can join now:
                  friends, chat and the map's own labels work, and campus
                  places are being added.
                </Text>
              ) : null}
            </View>
          );
        })}

        {error ? <Text style={s.error}>{error}</Text> : null}
      </ScrollView>

      <View style={s.footer}>
        <TouchableOpacity
          style={[s.btn, (!selected || saving || unchanged) && { opacity: 0.6 }]}
          onPress={save}
          disabled={!selected || saving || unchanged}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={s.btnText}>
              {changing ? (unchanged ? "Current university" : "Save") : "Continue"}
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F5" },
  back: {
    position: "absolute",
    top: Platform.OS === "web" ? 18 : 52,
    left: 16,
    zIndex: 2,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  content: { padding: 20, paddingTop: 64, paddingBottom: 24, width: "100%", maxWidth: 520, alignSelf: "center" },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#1a5c38",
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
    borderWidth: 6,
    borderColor: "#d7efe0",
  },
  title: { fontSize: 26, fontWeight: "800", color: "#0f2e1d", textAlign: "center", letterSpacing: -0.3 },
  sub: { fontSize: 14, color: "#5b6b62", textAlign: "center", lineHeight: 20, marginTop: 8, marginBottom: 22 },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#fff",
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
    borderWidth: 2,
    borderColor: "#eef1ee",
  },
  optionOn: { borderColor: "#1a5c38", backgroundColor: "#f3faf6" },
  badge: {
    width: 48,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#EAF6EE",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  badgeOn: { backgroundColor: "#1a5c38" },
  badgeText: { fontSize: 13, fontWeight: "800", color: "#1a5c38" },
  optionName: { fontSize: 15, fontWeight: "800", color: "#1f2937" },
  metaRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: 3 },
  optionSub: { fontSize: 12, color: "#4a7a5c" },
  pill: { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
  pillText: { fontSize: 10.5, fontWeight: "800" },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "#cfd8d3",
    alignItems: "center",
    justifyContent: "center",
  },
  radioOn: { backgroundColor: "#1a5c38", borderColor: "#1a5c38" },
  campusBox: { marginTop: -2, marginBottom: 10, paddingHorizontal: 6 },
  campusLabel: { fontSize: 12, fontWeight: "800", color: "#5b6b62", marginBottom: 6 },
  campusRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  campusChip: {
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#cfd8d3",
    backgroundColor: "#fff",
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  campusChipOn: { backgroundColor: "#1a5c38", borderColor: "#1a5c38" },
  campusChipText: { fontSize: 13, fontWeight: "700", color: "#1f2937" },
  note: {
    fontSize: 12.5,
    color: "#5b6b62",
    lineHeight: 18,
    marginTop: -2,
    marginBottom: 12,
    paddingHorizontal: 6,
  },
  error: { color: "#b3261e", fontSize: 13, marginTop: 10, textAlign: "center" },
  footer: { padding: 16, paddingBottom: Platform.OS === "ios" ? 34 : 16, backgroundColor: "#F5F7F5" },
  btn: {
    height: 54,
    borderRadius: 16,
    backgroundColor: "#1a5c38",
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    maxWidth: 520,
    alignSelf: "center",
  },
  btnText: { color: "#fff", fontSize: 16, fontWeight: "800" },
});