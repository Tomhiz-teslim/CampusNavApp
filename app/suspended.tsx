// app/suspended.tsx — shown to suspended or banned accounts (see _layout.tsx).
// Writes are also blocked by database.rules.json, so this is not the only guard.
import { useRouter } from "expo-router";
import { signOut } from "firebase/auth";
import { onValue, ref } from "firebase/database";
import { ShieldAlert } from "lucide-react-native";
import { useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { auth, database } from "../lib/firebase";
import type { UserStatus } from "../lib/moderation";
import { clearLiveLocation } from "../lib/privacy";

export default function SuspendedScreen() {
  const router = useRouter();
  const [status, setStatus] = useState<UserStatus | null>(null);

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    return onValue(ref(database, `userStatus/${uid}`), (s) => setStatus(s.val()));
  }, []);

  const banned = status?.type === "banned";
  const until =
    status?.until && !banned
      ? new Date(status.until).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
      : null;

  async function doSignOut() {
    await clearLiveLocation();
    await signOut(auth);
    router.replace("/login");
  }

  return (
    <View style={s.container}>
      <View style={s.card}>
        <View style={s.icon}>
          <ShieldAlert size={30} color="#fff" strokeWidth={2.2} />
        </View>
        <Text style={s.title}>{banned ? "Account banned" : "Account suspended"}</Text>
        <Text style={s.body}>
          {banned
            ? "Your account has been permanently banned for breaking CampusNav's Terms or Community Guidelines."
            : `Your account is temporarily suspended${until ? ` until ${until}` : ""} for breaking CampusNav's Terms or Community Guidelines.`}
        </Text>
        {status?.reason ? <Text style={s.reason}>Reason: {status.reason}</Text> : null}
        <Text style={s.body}>
          If you think this is a mistake, contact us through Help & Support and we will review it.
        </Text>

        <TouchableOpacity style={s.btn} onPress={() => router.push("/help-support")}>
          <Text style={s.btnText}>Help & Support</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.link} onPress={() => router.push("/legal/community" as any)}>
          <Text style={s.linkText}>Read the Community Guidelines</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.link} onPress={() => router.push("/delete-account" as any)}>
          <Text style={[s.linkText, { color: "#888" }]}>Delete my account</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.link} onPress={doSignOut}>
          <Text style={[s.linkText, { color: "#888" }]}>Sign out</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F5", justifyContent: "center", padding: 20 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 24,
    padding: 26,
    alignItems: "center",
    width: "100%",
    maxWidth: 460,
    alignSelf: "center",
    shadowColor: "#0f2e1d",
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  icon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#b3261e",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
    borderWidth: 6,
    borderColor: "#f8d7d3",
  },
  title: { fontSize: 22, fontWeight: "800", color: "#1f2937", marginBottom: 8, textAlign: "center" },
  body: { fontSize: 14.5, color: "#5b6b62", textAlign: "center", lineHeight: 21, marginBottom: 12 },
  reason: {
    fontSize: 13,
    color: "#7a1c16",
    textAlign: "center",
    marginBottom: 12,
    fontWeight: "700",
    backgroundColor: "#fdecea",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    overflow: "hidden",
  },
  btn: {
    backgroundColor: "#1a5c38",
    borderRadius: 14,
    paddingVertical: 15,
    paddingHorizontal: 24,
    marginTop: 8,
    alignSelf: "stretch",
    alignItems: "center",
  },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  link: { paddingVertical: 12 },
  linkText: { color: "#1a5c38", fontWeight: "800", fontSize: 14 },
});

// Previous styles (no longer used — safe to delete)
const sOld = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F5", justifyContent: "center", padding: 20 },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 22, alignItems: "center" },
  icon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#b3261e",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  title: { fontSize: 20, fontWeight: "800", color: "#222", marginBottom: 8 },
  body: { fontSize: 14, color: "#555", textAlign: "center", lineHeight: 20, marginBottom: 10 },
  reason: { fontSize: 13, color: "#b3261e", textAlign: "center", marginBottom: 10, fontWeight: "600" },
  btn: {
    backgroundColor: "#1a5c38",
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 24,
    marginTop: 6,
    alignSelf: "stretch",
    alignItems: "center",
  },
  btnText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  link: { paddingVertical: 12 },
  linkText: { color: "#1a5c38", fontWeight: "700", fontSize: 14 },
});