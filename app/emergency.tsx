import { useEffect, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
  Linking,
} from "react-native";
import { useRouter } from "expo-router";
import { database } from "../lib/firebase";
import { ref, onValue } from "firebase/database";
import { ComponentType } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  Home,
  Phone,
  ShieldAlert,
  Flame,
  Siren,
  Stethoscope,
} from "lucide-react-native";

// ── Emergency Contacts (fallback defaults) ──────────────────────────────────
// Real numbers should live in the Firebase `emergencyContacts` node so
// admins can update them without an app release. These are shown only
// until that node has data — replace with UNILAG's actual lines before
// shipping, or push real data into Firebase directly.
type EmergencyContact = { id: string; name: string; number: string; sub?: string };
type EmergencyGroup = { category: string; icon: string; contacts: EmergencyContact[] };

const DEFAULT_EMERGENCY_CONTACTS: EmergencyGroup[] = [
  {
    category: "Fire Service",
    icon: "🔥",
    contacts: [
      { id: "fire-service", name: "Fire Service", number: "07086196426" },
    ],
  },
  // Add Campus Security, Health Centre and Hall Wardens here once you
  // have their real numbers.
];
function getCategoryIcon(category?: string): ComponentType<any> {
  const c = (category || "").toLowerCase();
  if (c.includes("fire")) return Flame;
  if (c.includes("security")) return Siren;
  if (c.includes("health") || c.includes("medical")) return Stethoscope;
  if (c.includes("warden") || c.includes("hall")) return Home;
  return ShieldAlert;
}

export default function EmergencyScreen() {
  const router = useRouter();
  const [groups, setGroups] = useState<EmergencyGroup[]>(DEFAULT_EMERGENCY_CONTACTS);
  const [loading, setLoading] = useState(true);
  const [usingDefaults, setUsingDefaults] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    // Safety net: if Firebase never calls back (denied rules, dropped
    // connection, etc.) don't leave the user staring at a spinner forever —
    // fall back to the defaults after a few seconds.
    const timeout = setTimeout(() => {
      setLoading((wasLoading) => {
        if (wasLoading) {
          setGroups(DEFAULT_EMERGENCY_CONTACTS);
          setUsingDefaults(true);
          setLoadError(true);
        }
        return false;
      });
    }, 6000);

    const unsub = onValue(
      ref(database, "emergencyContacts"),
      (snap) => {
        clearTimeout(timeout);
        setLoadError(false);
        const data = snap.val();
        if (data && Array.isArray(data) && data.length > 0) {
          setGroups(data);
          setUsingDefaults(false);
        } else if (data && typeof data === "object" && Object.keys(data).length > 0) {
          // Also accept an object-of-groups shape (Firebase push keys etc.)
          setGroups(Object.values(data) as EmergencyGroup[]);
          setUsingDefaults(false);
        } else {
          setGroups(DEFAULT_EMERGENCY_CONTACTS);
          setUsingDefaults(true);
        }
        setLoading(false);
      },
      (error) => {
        // Firebase denied the read or the request otherwise failed —
        // don't hang on the spinner, just fall back to defaults.
        clearTimeout(timeout);
        console.error("emergencyContacts read failed:", error);
        setGroups(DEFAULT_EMERGENCY_CONTACTS);
        setUsingDefaults(true);
        setLoadError(true);
        setLoading(false);
      }
    );
    return () => {
      clearTimeout(timeout);
      unsub();
    };
  }, []);

  function call(number: string) {
    const cleaned = number.replace(/[^0-9+]/g, "");
    if (!cleaned) return;
    Alert.alert(
      "Call this number?",
      cleaned,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Call", onPress: () => Linking.openURL(`tel:${cleaned}`) },
      ]
    );
  }

  // Primary SOS number: first contact of the first group (Campus Security
  // by convention), used for the big one-tap button up top.
  const sosContact = groups[0]?.contacts?.[0];

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft size={22} color="#fff" strokeWidth={2.4} />
        </TouchableOpacity>
        <View style={styles.headerTitleRow}>
          <View style={styles.headerIconBox}>
            <ShieldAlert size={15} color="#fff" strokeWidth={2.2} />
          </View>
          <Text style={styles.headerTitle}>Emergency Contacts</Text>
        </View>
        <View style={{ width: 34 }} />
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#1a5c38" />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {/* Not an emergency service — see app/legal disclaimer */}
          <View style={styles.notEmergency}>
            <AlertTriangle size={15} color="#9a6700" strokeWidth={2.4} />
            <Text style={styles.notEmergencyText}>
              CampusNav is not an emergency service and does not alert anyone for you. In an
              emergency, call campus security or Nigeria's national emergency number 112 directly.
              Numbers below are provided for convenience and may change.{" "}
              <Text style={{ fontWeight: "800" }} onPress={() => router.push("/legal/disclaimer" as any)}>
                Read the disclaimer
              </Text>
            </Text>
          </View>
          {sosContact && (
            <TouchableOpacity style={styles.sosBtn} onPress={() => call(sosContact.number)} activeOpacity={0.85}>
              <View style={styles.sosBtnIconBox}>
                <Siren size={24} color="#fff" strokeWidth={2.2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sosBtnTitle}>Emergency — Call Security Now</Text>
                <Text style={styles.sosBtnSub}>{sosContact.name}</Text>
              </View>
            </TouchableOpacity>
          )}

          {groups.map((group, gi) => {
            const GroupIcon = getCategoryIcon(group.category);
            return (
              <View key={group.category ?? gi} style={styles.group}>
                <View style={styles.groupTitleRow}>
                  <GroupIcon size={13} color="#888" strokeWidth={2.4} />
                  <Text style={styles.groupTitle}>{group.category}</Text>
                </View>
                {group.contacts?.map((c, ci) => (
                  <TouchableOpacity
                    key={c.id ?? ci}
                    style={styles.contactRow}
                    activeOpacity={0.7}
                    onPress={() => call(c.number)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.contactName}>{c.name}</Text>
                      {c.sub ? <Text style={styles.contactSub}>{c.sub}</Text> : null}
                      <Text style={styles.contactNumber}>{c.number}</Text>
                    </View>
                    <View style={styles.callBtn}>
                      <Phone size={12} color="#fff" strokeWidth={2.4} />
                      <Text style={styles.callBtnText}>Call</Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            );
          })}
          <View style={{ height: 32 }} />
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  notEmergency: {
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-start",
    backgroundColor: "#fff8e1",
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  notEmergencyText: { flex: 1, fontSize: 12.5, color: "#7a5300", lineHeight: 18 },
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
    width: 34, height: 34,
    alignItems: "center", justifyContent: "center",
  },
  headerTitleRow: { flexDirection: "row", alignItems: "center", gap: 9 },
  headerIconBox: {
    width: 26, height: 26, borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center", justifyContent: "center",
  },
  headerTitle: { color: "#fff", fontSize: 18, fontWeight: "700" },

  centerBox: { flex: 1, alignItems: "center", justifyContent: "center" },

  content: { padding: 16 },

  sosBtn: {
    backgroundColor: "#cc2222",
    borderRadius: 14,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginBottom: 16,
    shadowColor: "#cc2222",
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  sosBtnIconBox: {
    width: 48, height: 48, borderRadius: 24,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center", justifyContent: "center",
  },
  sosBtnTitle: { color: "#fff", fontSize: 16, fontWeight: "800" },
  sosBtnSub: { color: "rgba(255,255,255,0.85)", fontSize: 12, marginTop: 2 },

  notice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: "#fffbec",
    borderWidth: 1,
    borderColor: "#f0d070",
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
  },
  noticeText: { color: "#b07d00", fontSize: 12, lineHeight: 17, flex: 1 },

  group: { marginBottom: 20 },
  groupTitleRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  groupTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#888",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  contactRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#f0f0f0",
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  contactName: { fontSize: 15, fontWeight: "700", color: "#222" },
  contactSub: { fontSize: 12, color: "#888", marginTop: 2 },
  contactNumber: { fontSize: 13, color: "#1a5c38", marginTop: 4, fontWeight: "600" },
  callBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#1a5c38",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginLeft: 10,
  },
  callBtnText: { color: "#fff", fontSize: 13, fontWeight: "700" },
});