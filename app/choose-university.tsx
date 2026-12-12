// app/choose-university.tsx — shown once, right after a new account is created.
//
// CampusNav currently serves the University of Lagos only, so it's the one
// choice that can be picked; the others are shown blurred as "coming soon".
// Saving writes users/{uid}/university and clears users/{uid}/needsUniversity,
// which is what app/_layout.tsx checks to send new accounts here.
import { router } from "expo-router";
import { ref, update } from "firebase/database";
import { Check, GraduationCap, Lock } from "lucide-react-native";
import { useState } from "react";
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { auth, database } from "../lib/firebase";

const AVAILABLE = "University of Lagos";
const COMING_SOON = [
  "Obafemi Awolowo University",
  "University of Ibadan",
  "University of Nigeria, Nsukka",
  "Ahmadu Bello University",
  "Lagos State University",
  "Covenant University",
  "University of Benin",
];

// Web supports a real blur; on phones the faded look does the same job.
const blur: any = Platform.OS === "web" ? { filter: "blur(2.5px)" } : {};

export default function ChooseUniversityScreen() {
  const [selected, setSelected] = useState<string | null>(AVAILABLE);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    const user = auth.currentUser;
    if (!user || !selected) return;
    setSaving(true);
    setError("");
    try {
      await update(ref(database, `users/${user.uid}`), {
        university: selected,
        needsUniversity: null,
      });
      router.replace("/home");
    } catch (e: any) {
      setError(e?.message || "Couldn't save. Check your connection and try again.");
      setSaving(false);
    }
  }

  return (
    <View style={s.container}>
      <ScrollView contentContainerStyle={s.content}>
        <View style={s.iconCircle}>
          <GraduationCap size={32} color="#fff" strokeWidth={2.2} />
        </View>
        <Text style={s.title}>Choose your university</Text>
        <Text style={s.sub}>
          We'll set up CampusNav for your campus. More universities are coming soon.
        </Text>

        <TouchableOpacity
          style={[s.option, selected === AVAILABLE && s.optionOn]}
          onPress={() => setSelected(AVAILABLE)}
          activeOpacity={0.85}
        >
          <View style={[s.badge, selected === AVAILABLE && s.badgeOn]}>
            <Text style={[s.badgeText, selected === AVAILABLE && { color: "#fff" }]}>UL</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.optionName}>{AVAILABLE}</Text>
            <Text style={s.optionSub}>Akoka, Lagos · Available now</Text>
          </View>
          <View style={[s.radio, selected === AVAILABLE && s.radioOn]}>
            {selected === AVAILABLE ? <Check size={14} color="#fff" strokeWidth={3} /> : null}
          </View>
        </TouchableOpacity>

        <Text style={s.section}>COMING SOON</Text>
        {COMING_SOON.map((u) => (
          <View key={u} style={[s.option, s.optionLocked]} pointerEvents="none">
            <View style={[s.badge, blur]}>
              <Text style={s.badgeText}>{u.split(" ").map((w) => w[0]).join("").slice(0, 2)}</Text>
            </View>
            <Text style={[s.optionName, s.lockedName, blur]} numberOfLines={1}>
              {u}
            </Text>
            <Lock size={14} color="#9aa8a0" strokeWidth={2.4} />
          </View>
        ))}

        {error ? <Text style={s.error}>{error}</Text> : null}
      </ScrollView>

      <View style={s.footer}>
        <TouchableOpacity
          style={[s.btn, (!selected || saving) && { opacity: 0.6 }]}
          onPress={save}
          disabled={!selected || saving}
        >
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Continue</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F5" },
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
  optionLocked: { opacity: 0.55, backgroundColor: "#fafbfa" },
  badge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#EAF6EE",
    alignItems: "center",
    justifyContent: "center",
  },
  badgeOn: { backgroundColor: "#1a5c38" },
  badgeText: { fontSize: 14, fontWeight: "800", color: "#1a5c38" },
  optionName: { fontSize: 15, fontWeight: "800", color: "#1f2937" },
  lockedName: { flex: 1, color: "#6b7280" },
  optionSub: { fontSize: 12, color: "#4a7a5c", marginTop: 2 },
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
  section: { fontSize: 11, fontWeight: "800", color: "#9aa8a0", letterSpacing: 1, marginTop: 14, marginBottom: 10 },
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