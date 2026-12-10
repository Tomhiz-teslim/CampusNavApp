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
          see it, and how we keep the community safe. If we've updated them since you last agreed,
          you'll see this screen again.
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