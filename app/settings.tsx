import { useEffect, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Switch,
  Alert,
  ActivityIndicator,
} from "react-native";
import { useRouter } from "expo-router";
import { auth, database } from "../lib/firebase";
import { ref, onValue, update } from "firebase/database";
import { signOut } from "firebase/auth";
import {
  clearLiveLocation,
  downloadMyData,
  LOCATION_SHARING_EXPLAINER,
  setLocationSharingPreference,
} from "../lib/privacy";
import { setPushEnabled } from "../lib/notifications";
import { useMyUniversity } from "../lib/myUniversity";

export default function SettingsScreen() {
  const router = useRouter();
  const user = auth.currentUser;

  const { university: myUni, campus: myCampus } = useMyUniversity();
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  // Emails about new events & updates (ON unless the user turns it off)
  const [emailEnabled, setEmailEnabled] = useState(true);
  // OFF by default — users must switch live location sharing on themselves.
  const [locationSharingEnabled, setLocationSharingEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);

    useEffect(() => {
    if (!user) return;
    const unsub = onValue(ref(database, `users/${user.uid}/settings`), (snap) => {
      const d = snap.val() || {};
      setNotificationsEnabled(d.notificationsEnabled ?? true);
      setEmailEnabled(d.emailNotifications !== false);
      setLocationSharingEnabled(d.locationSharingEnabled === true);
      setLoading(false);
    });
    return () => unsub();
  }, []);

    async function saveSetting(key: string, value: boolean) {
    if (!user) return;
    setSaving(true);
    try {
      await update(ref(database, `users/${user.uid}/settings`), { [key]: value });
    } catch (e: any) {
      Alert.alert("Couldn't save", e.message || "Please try again.");
    }
    setSaving(false);
  }

  async function toggleNotifications(value: boolean) {
    if (!user) return;
    setNotificationsEnabled(value);
    setSaving(true);
    try {
      // OFF also deletes this device's push tokens, so no pushes can be sent.
      await setPushEnabled(user.uid, value);
    } catch (e: any) {
      setNotificationsEnabled(!value);
      Alert.alert("Couldn't save", e.message || "Please try again.");
    }
    setSaving(false);
  }

  async function applyLocationSharing(value: boolean) {
    if (!user) return;
    setLocationSharingEnabled(value);
    setSaving(true);
    try {
      // Same setting the Home screen reads; turning it off deletes the shared location.
      await setLocationSharingPreference(user.uid, value);
    } catch (e: any) {
      setLocationSharingEnabled(!value);
      Alert.alert("Couldn't save", e.message || "Please try again.");
    }
    setSaving(false);
  }

  function toggleLocationSharing(value: boolean) {
    applyLocationSharing(value);
  }

  async function handleDownloadData() {
    setExporting(true);
    try {
      const msg = await downloadMyData();
      Alert.alert("Your data", msg);
    } catch (e: any) {
      Alert.alert("Couldn't prepare your data", e.message || "Please try again.");
    }
    setExporting(false);
  }

  function handleSignOut() {
    Alert.alert("Sign Out", "Are you sure you want to sign out?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign Out",
        style: "destructive",
        onPress: async () => {
          await signOut(auth);
          router.replace("/login");
        },
      },
    ]);
  }

  function handleDeleteAccount() {
    // Full workflow (explanation, re-authentication, data clean-up) lives in its own screen.
    router.push("/delete-account" as any);
  }

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <Text style={styles.backIcon}>←</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Settings</Text>
          <View style={{ width: 36 }} />
        </View>
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#1a5c38" />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backIcon}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Settings</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.sectionTitle}>NOTIFICATIONS</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>Push Notifications</Text>
              <Text style={styles.rowSub}>Event reminders, submission updates & alerts</Text>
            </View>
            <Switch
              value={notificationsEnabled}
              onValueChange={toggleNotifications}
              trackColor={{ false: "#e0e0e0", true: "#a8d5bb" }}
              thumbColor={notificationsEnabled ? "#1a5c38" : "#f4f3f4"}
            />
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>Email updates</Text>
              <Text style={styles.rowSub}>New events & CampusNav news, sent to {user?.email || "your email"}</Text>
            </View>
            <Switch
              value={emailEnabled}
              onValueChange={(v) => {
                setEmailEnabled(v);
                saveSetting("emailNotifications", v);
              }}
              trackColor={{ false: "#e0e0e0", true: "#a8d5bb" }}
              thumbColor={emailEnabled ? "#1a5c38" : "#f4f3f4"}
            />
          </View>
        </View>

        <Text style={styles.sectionTitle}>PRIVACY</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>Share Live Location with Friends</Text>
              <Text style={styles.rowSub}>
                {locationSharingEnabled
                  ? "ON · accepted friends can see you while the app is open"
                  : "OFF · nobody can see your location"}
              </Text>
            </View>
            <Switch
              value={locationSharingEnabled}
              onValueChange={toggleLocationSharing}
              trackColor={{ false: "#e0e0e0", true: "#a8d5bb" }}
              thumbColor={locationSharingEnabled ? "#1a5c38" : "#f4f3f4"}
            />
          </View>
          <View style={styles.divider} />
          <TouchableOpacity style={styles.row} onPress={() => router.push("/manage-friends" as any)}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>Manage Friends</Text>
              <Text style={styles.rowSub}>Remove or block friends, and handle requests</Text>
            </View>
            <Text style={styles.rowArrow}>›</Text>
          </TouchableOpacity>
        </View>

        {saving && (
          <View style={styles.savingRow}>
            <ActivityIndicator size="small" color="#1a5c38" />
            <Text style={styles.savingText}>  Saving…</Text>
          </View>
        )}

        <Text style={[styles.sectionTitle, { marginTop: 28 }]}>UNIVERSITY</Text>
        <View style={styles.card}>
          <TouchableOpacity
            style={styles.row}
            onPress={() => router.push("/change-university" as any)}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>{myUni.name}</Text>
              <Text style={styles.rowSub}>
                {myCampus.name} · Tap to change university
              </Text>
            </View>
            <Text style={styles.rowArrow}>›</Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.sectionTitle, { marginTop: 28 }]}>LEGAL & YOUR DATA</Text>
        <View style={styles.card}>
          {[
            { label: "Privacy Policy", sub: "What we collect and your rights", to: "/legal/privacy" },
            { label: "Terms and Conditions", sub: "Rules for using CampusNav", to: "/legal/terms" },
            { label: "Community Guidelines", sub: "Keeping CampusNav safe", to: "/legal/community" },
            { label: "All policies", sub: "Disclaimers, provider agreement, copyright", to: "/legal" },
          ].map((it) => (
            <View key={it.to}>
              <TouchableOpacity style={styles.row} onPress={() => router.push(it.to as any)}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowLabel}>{it.label}</Text>
                  <Text style={styles.rowSub}>{it.sub}</Text>
                </View>
                <Text style={styles.rowArrow}>›</Text>
              </TouchableOpacity>
              <View style={styles.divider} />
            </View>
          ))}

        </View>

        <Text style={[styles.sectionTitle, { marginTop: 28 }]}>ACCOUNT</Text>
        <View style={styles.card}>
          <TouchableOpacity style={styles.row} onPress={handleSignOut}>
            <Text style={[styles.rowLabel, { color: "#1a5c38" }]}>Sign Out</Text>
          </TouchableOpacity>
          <View style={styles.divider} />
          <TouchableOpacity style={styles.row} onPress={handleDeleteAccount}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowLabel, { color: "#cc2222" }]}>Delete Account</Text>
              <Text style={styles.rowSub}>Permanently delete your account and personal data</Text>
            </View>
            <Text style={styles.rowArrow}>›</Text>
          </TouchableOpacity>
        </View>

        <View style={{ height: 32 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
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
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center", justifyContent: "center",
  },
  backIcon: { color: "#fff", fontSize: 18, fontWeight: "bold" },
  headerTitle: { color: "#fff", fontSize: 20, fontWeight: "700" },

  centerBox: { flex: 1, alignItems: "center", justifyContent: "center" },

  content: { padding: 16 },

  sectionTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: "#999",
    letterSpacing: 1,
    marginBottom: 8,
  },

  card: {
    backgroundColor: "#fff",
    borderRadius: 12,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: "#f0f0f0",
    marginBottom: 4,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
  },
  rowLabel: { fontSize: 15, fontWeight: "600", color: "#222" },
  rowSub: { fontSize: 12, color: "#999", marginTop: 2 },
  rowArrow: { fontSize: 20, color: "#ccc", marginLeft: 8 },
  divider: { height: 1, backgroundColor: "#f0f0f0" },

  savingRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 10 },
  savingText: { color: "#888", fontSize: 12 },
});