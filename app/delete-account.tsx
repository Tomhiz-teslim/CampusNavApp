// app/delete-account.tsx — explains deletion, re-authenticates, deletes.
// Reached from Settings → Delete Account and Account → Delete my account.
import { useRouter } from "expo-router";
import { AlertTriangle, CheckCircle2, ChevronLeft, Download, Trash2 } from "lucide-react-native";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { deleteMyAccount, reauthenticate } from "../lib/accountDeletion";
import { auth } from "../lib/firebase";
import { CONTACT } from "../lib/legal";
import { downloadMyData } from "../lib/privacy";

const DELETED = [
  "Your profile, profile picture, contact details and settings",
  "Your friends, friend requests, blocks and conversations with your friends",
  "Your shared live location, online status and notification token",
  "Your service listings, ratings, bookmarks and recently viewed items",
  "Your Lost & Found posts and pending location suggestions",
  "Your sign-in account",
];
const KEPT = [
  "Payment confirmation records for listings (accounting)",
  "Reports made by or about you, and moderation records (safety)",
  "A record of when you accepted our policies",
];

export default function DeleteAccountScreen() {
  const router = useRouter();
  const user = auth.currentUser;
  const usesPassword = !!user?.providerData.some((p) => p.providerId === "password");
  const [password, setPassword] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [exportMsg, setExportMsg] = useState("");
  const [exporting, setExporting] = useState(false);

  const ready = confirmText.trim().toUpperCase() === "DELETE" && (!usesPassword || password.length > 0);

  async function handleExport() {
    setExporting(true);
    setExportMsg("");
    try {
      setExportMsg(await downloadMyData());
    } catch (e: any) {
      setExportMsg(e?.message || "Couldn't prepare your data.");
    }
    setExporting(false);
  }

  async function handleDelete() {
    if (!ready || busy) return;
    setBusy(true);
    setError("");
    try {
      setProgress("Confirming it's you…");
      await reauthenticate(usesPassword ? password : undefined);
      await deleteMyAccount(setProgress);
      setProgress("");
      router.replace("/login");
    } catch (e: any) {
      setBusy(false);
      setProgress("");
      const code = e?.code || "";
      if (code === "auth/wrong-password" || code === "auth/invalid-credential") {
        setError("That password isn't right. Your account has not been deleted.");
      } else if (code === "auth/too-many-requests") {
        setError("Too many attempts. Please wait a few minutes and try again.");
      } else if (code === "auth/popup-closed-by-user") {
        setError("Google confirmation was cancelled. Your account has not been deleted.");
      } else {
        setError(
          (e?.message || "Something went wrong.") +
            ` If this keeps happening, email ${CONTACT.privacyEmail} to request deletion.`,
        );
      }
    }
  }

  if (!user) {
    return (
      <View style={[s.container, { justifyContent: "center", alignItems: "center", padding: 24 }]}>
        <CheckCircle2 size={36} color="#1a5c38" strokeWidth={2} />
        <Text style={s.title}>You're signed out</Text>
        <TouchableOpacity onPress={() => router.replace("/login")}>
          <Text style={s.link}>Go to sign in</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={s.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={s.backBtn} disabled={busy}>
          <ChevronLeft size={20} color="#fff" strokeWidth={2.4} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Delete Account</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <View style={s.warnCard}>
          <AlertTriangle size={20} color="#b3261e" strokeWidth={2.2} />
          <Text style={s.warnText}>
            Deleting your account is permanent and can't be undone. You'll be signed out on every
            device.
          </Text>
        </View>

        <Text style={s.section}>WHAT WILL BE DELETED</Text>
        <View style={s.card}>
          {DELETED.map((t) => (
            <Text key={t} style={s.item}>•  {t}</Text>
          ))}
        </View>

        <Text style={s.section}>WHAT WE KEEP, AND WHY</Text>
        <View style={s.card}>
          {KEPT.map((t) => (
            <Text key={t} style={s.item}>•  {t}</Text>
          ))}
          <Text style={s.note}>
            These are kept only as long as needed, with restricted access, as described in the{" "}
            <Text style={s.link} onPress={() => router.push("/legal/privacy" as any)}>
              Privacy Policy
            </Text>
            .
          </Text>
        </View>

        <TouchableOpacity style={s.exportBtn} onPress={handleExport} disabled={exporting || busy}>
          {exporting ? (
            <ActivityIndicator color="#1a5c38" />
          ) : (
            <>
              <Download size={16} color="#1a5c38" strokeWidth={2.4} />
              <Text style={s.exportText}>Download a copy of my data first</Text>
            </>
          )}
        </TouchableOpacity>
        {exportMsg ? <Text style={s.note}>{exportMsg}</Text> : null}

        <Text style={s.section}>CONFIRM</Text>
        <View style={s.card}>
          {usesPassword ? (
            <>
              <Text style={s.label}>Your password</Text>
              <TextInput
                style={s.input}
                value={password}
                onChangeText={(t) => { setPassword(t); setError(""); }}
                secureTextEntry
                autoCapitalize="none"
                placeholder="Enter your password"
                placeholderTextColor="#aaa"
                editable={!busy}
              />
            </>
          ) : (
            <Text style={s.note}>You'll be asked to confirm with your Google account.</Text>
          )}
          <Text style={s.label}>Type DELETE to confirm</Text>
          <TextInput
            style={s.input}
            value={confirmText}
            onChangeText={(t) => { setConfirmText(t); setError(""); }}
            autoCapitalize="characters"
            placeholder="DELETE"
            placeholderTextColor="#ccc"
            editable={!busy}
          />

          {error ? <Text style={s.error}>{error}</Text> : null}
          {progress ? (
            <View style={s.progressRow}>
              <ActivityIndicator size="small" color="#b3261e" />
              <Text style={s.progressText}>{progress}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[s.deleteBtn, (!ready || busy) && { opacity: 0.5 }]}
            onPress={handleDelete}
            disabled={!ready || busy}
          >
            <Trash2 size={16} color="#fff" strokeWidth={2.4} />
            <Text style={s.deleteText}>Permanently delete my account</Text>
          </TouchableOpacity>
        </View>

        <Text style={s.footer}>
          Can't access the app? Email {CONTACT.privacyEmail} from your account's email address to
          request deletion.
        </Text>
        <View style={{ height: 40 }} />
      </ScrollView>
    </KeyboardAvoidingView>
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
  content: { padding: 16, width: "100%", maxWidth: 620, alignSelf: "center" },
  title: { fontSize: 18, fontWeight: "800", color: "#222", marginTop: 10 },
  warnCard: {
    flexDirection: "row", gap: 12, backgroundColor: "#fdecea", borderRadius: 16, padding: 16,
    alignItems: "flex-start", marginBottom: 18, borderWidth: 1, borderColor: "#f6c9c4",
  },
  warnText: { flex: 1, fontSize: 14, color: "#7a1c16", lineHeight: 20, fontWeight: "700" },
  section: { fontSize: 11, fontWeight: "800", color: "#9aa8a0", letterSpacing: 1.2, marginBottom: 10, marginTop: 8 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 18,
    shadowColor: "#0f2e1d",
    shadowOpacity: 0.06,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
    padding: 16,
    marginBottom: 16,
  },
  item: { fontSize: 14, color: "#374151", lineHeight: 23 },
  note: { fontSize: 12.5, color: "#7b8a82", lineHeight: 18, marginTop: 10 },
  link: { color: "#1a5c38", fontWeight: "800" },
  exportBtn: {
    flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center",
    backgroundColor: "#EAF6EE", borderRadius: 14, height: 50, marginBottom: 6,
    borderWidth: 1, borderColor: "#d3ebdc",
  },
  exportText: { color: "#1a5c38", fontWeight: "800", fontSize: 14 },
  label: { fontSize: 12.5, fontWeight: "800", color: "#4b5563", marginBottom: 8, marginTop: 8 },
  input: {
    borderWidth: 1.5, borderColor: "#e3e8e5", borderRadius: 12, padding: 13, fontSize: 15,
    color: "#222", marginBottom: 6, backgroundColor: "#fafcfb",
  },
  error: { color: "#b3261e", fontSize: 13, marginTop: 8, backgroundColor: "#fdecea", padding: 10, borderRadius: 10 },
  progressRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  progressText: { color: "#b3261e", fontSize: 13, fontWeight: "700" },
  deleteBtn: {
    flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center",
    backgroundColor: "#b3261e", borderRadius: 14, height: 54, marginTop: 16,
    shadowColor: "#b3261e", shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4,
  },
  deleteText: { color: "#fff", fontWeight: "800", fontSize: 15.5 },
  footer: { fontSize: 12, color: "#8a978f", textAlign: "center", lineHeight: 17 },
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
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.15)", alignItems: "center", justifyContent: "center",
  },
  headerTitle: { color: "#fff", fontSize: 20, fontWeight: "700" },
  content: { padding: 16 },
  title: { fontSize: 18, fontWeight: "800", color: "#222", marginTop: 10 },
  warnCard: {
    flexDirection: "row", gap: 10, backgroundColor: "#fdecea", borderRadius: 12, padding: 14,
    alignItems: "flex-start", marginBottom: 16,
  },
  warnText: { flex: 1, fontSize: 13.5, color: "#7a1c16", lineHeight: 19, fontWeight: "600" },
  section: { fontSize: 11, fontWeight: "700", color: "#999", letterSpacing: 1, marginBottom: 8, marginTop: 6 },
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#f0f0f0", marginBottom: 14 },
  item: { fontSize: 13.5, color: "#333", lineHeight: 21 },
  note: { fontSize: 12, color: "#888", lineHeight: 17, marginTop: 8 },
  link: { color: "#1a5c38", fontWeight: "700" },
  exportBtn: {
    flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center",
    backgroundColor: "#EAF6EE", borderRadius: 12, height: 46, marginBottom: 4,
  },
  exportText: { color: "#1a5c38", fontWeight: "700", fontSize: 14 },
  label: { fontSize: 12, fontWeight: "700", color: "#555", marginBottom: 6, marginTop: 6 },
  input: {
    borderWidth: 1.5, borderColor: "#e0e0e0", borderRadius: 10, padding: 12, fontSize: 15,
    color: "#222", marginBottom: 6,
  },
  error: { color: "#b3261e", fontSize: 13, marginTop: 8 },
  progressRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
  progressText: { color: "#b3261e", fontSize: 13, fontWeight: "600" },
  deleteBtn: {
    flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center",
    backgroundColor: "#b3261e", borderRadius: 12, height: 50, marginTop: 14,
  },
  deleteText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  footer: { fontSize: 12, color: "#888", textAlign: "center", lineHeight: 17 },
});