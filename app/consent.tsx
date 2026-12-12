// app/consent.tsx
// Shown by app/_layout.tsx to any signed-in user whose recorded policy
// versions are missing or out of date: Google sign-ups, accounts created
// before policies existed, and everyone after a material policy change.
import { useRouter } from "expo-router";
import { signOut } from "firebase/auth";
import { ShieldCheck } from "lucide-react-native";
import { useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { auth } from "../lib/firebase";
import { recordConsent, UNILAG_DISCLAIMER_SHORT } from "../lib/legal";
import { clearLiveLocation } from "../lib/privacy";
import { Checkbox, PolicyLinks } from "../components/ConsentControls";

export default function ConsentScreen() {
  const router = useRouter();
  const [agree, setAgree] = useState(false);
  const [age, setAge] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function accept() {
    const user = auth.currentUser;
    if (!user) return router.replace("/login");
    if (!agree || !age) {
      setError("Please tick both boxes to continue.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await recordConsent(user.uid, true);
      // _layout.tsx moves the user on once the new record is seen.
      router.replace("/home");
    } catch (e: any) {
      setError(e?.message || "Couldn't save your choice. Check your connection and try again.");
      setSaving(false);
    }
  }

  async function decline() {
    await clearLiveLocation();
    await signOut(auth);
    router.replace("/login");
  }

  return (
    <View style={s.container}>
      <ScrollView contentContainerStyle={s.content}>
        <View style={s.iconCircle}>
          <ShieldCheck size={30} color="#fff" strokeWidth={2.2} />
        </View>
        <Text style={s.title}>Before you continue</Text>
        <Text style={s.sub}>
          Please review and accept CampusNav's policies. They explain what data we collect, who can
          see it, and how we keep the community safe. You'll only be asked once.
        </Text>

        <View style={s.card}>
          <PolicyLinks onOpen={(d) => router.push(`/legal/${d}` as any)} />

          <Checkbox checked={agree} onToggle={() => { setAgree((v) => !v); setError(""); }}>
            <Text style={s.checkText}>
              I have read and agree to the Terms and Conditions, Privacy Policy and Community
              Guidelines.
            </Text>
          </Checkbox>
          <Checkbox checked={age} onToggle={() => { setAge((v) => !v); setError(""); }}>
            <Text style={s.checkText}>
              I am 18 or older, or I have my parent's or guardian's permission to use CampusNav.
            </Text>
          </Checkbox>

          <Text style={s.note}>
            Live location sharing and notifications are optional and controlled separately in
            Settings.
          </Text>

          {error ? <Text style={s.error}>{error}</Text> : null}

          <TouchableOpacity
            style={[s.btn, (!agree || !age) && s.btnDisabled]}
            onPress={accept}
            disabled={saving}
          >
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Accept and continue</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={s.secondary} onPress={decline} disabled={saving}>
            <Text style={s.secondaryText}>Decline and sign out</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push("/delete-account" as any)} disabled={saving}>
            <Text style={[s.secondaryText, { textAlign: "center", fontSize: 12 }]}>
              Or delete my account and data
            </Text>
          </TouchableOpacity>
        </View>

        <Text style={s.footer}>{UNILAG_DISCLAIMER_SHORT}</Text>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F5" },
  content: { padding: 20, paddingTop: 72, paddingBottom: 40, width: "100%", maxWidth: 520, alignSelf: "center" },
  iconCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: "#1a5c38",
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
    borderWidth: 6,
    borderColor: "#d7efe0",
  },
  title: { fontSize: 26, fontWeight: "800", color: "#0f2e1d", textAlign: "center", letterSpacing: -0.3 },
  sub: { fontSize: 14.5, color: "#5b6b62", textAlign: "center", lineHeight: 21, marginTop: 10, marginBottom: 22, paddingHorizontal: 6 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 22,
    padding: 20,
    shadowColor: "#0f2e1d",
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  checkText: { fontSize: 14, color: "#1f2937", lineHeight: 20 },
  note: { fontSize: 12, color: "#4a6b58", lineHeight: 17, marginBottom: 14, backgroundColor: "#f1f8f4", padding: 10, borderRadius: 10 },
  error: { color: "#b3261e", fontSize: 13, marginBottom: 10, backgroundColor: "#fdecea", padding: 10, borderRadius: 10 },
  btn: {
    height: 54,
    borderRadius: 16,
    backgroundColor: "#1a5c38",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#1a5c38",
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  btnDisabled: { opacity: 0.5 },
  btnText: { color: "#fff", fontSize: 16, fontWeight: "800", letterSpacing: 0.2 },
  secondary: { alignItems: "center", paddingVertical: 14 },
  secondaryText: { color: "#6b7f73", fontWeight: "700", fontSize: 14 },
  footer: { fontSize: 11, color: "#9aa8a0", textAlign: "center", marginTop: 20, lineHeight: 16 },
});

// Previous styles (no longer used — safe to delete)
const sOld = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F5" },
  content: { padding: 20, paddingTop: 64 },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#1a5c38",
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  title: { fontSize: 24, fontWeight: "800", color: "#1a5c38", textAlign: "center" },
  sub: { fontSize: 14, color: "#555", textAlign: "center", lineHeight: 20, marginTop: 8, marginBottom: 18 },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 18, borderWidth: 1, borderColor: "#eef1ee" },
  checkText: { fontSize: 13, color: "#333", lineHeight: 19 },
  note: { fontSize: 12, color: "#888", lineHeight: 17, marginBottom: 12 },
  error: { color: "#cc0000", fontSize: 13, marginBottom: 10 },
  btn: {
    height: 50,
    borderRadius: 14,
    backgroundColor: "#1a5c38",
    alignItems: "center",
    justifyContent: "center",
  },
  btnDisabled: { opacity: 0.55 },
  btnText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  secondary: { alignItems: "center", paddingVertical: 14 },
  secondaryText: { color: "#888", fontWeight: "600", fontSize: 14 },
  footer: { fontSize: 11, color: "#999", textAlign: "center", marginTop: 18 },
});