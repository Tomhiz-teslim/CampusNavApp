// app/admin-emergency.tsx — admins add, edit and remove emergency contacts.
//
// Saved to Firebase `emergencyContacts`; the Emergency Contacts screen shows
// the changes straight away for everyone, with no app update. The database
// rules only let admins write there; the role check below only decides what
// to show.
import { useRouter } from "expo-router";
import { get, onValue, ref, set } from "firebase/database";
import { ChevronLeft, Plus, ShieldAlert, Trash2 } from "lucide-react-native";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { auth, database } from "../lib/firebase";
import {
  DEFAULT_EMERGENCY_CONTACTS,
  EmergencyGroup,
  normaliseGroups,
} from "../lib/emergencyContacts";

const GREEN = "#1a5c38";
const newId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export default function AdminEmergencyScreen() {
  const router = useRouter();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [groups, setGroups] = useState<EmergencyGroup[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [fromDefaults, setFromDefaults] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) {
      setIsAdmin(false);
      return;
    }
    get(ref(database, `users/${uid}/role`))
      .then((s) => setIsAdmin(s.val() === "admin"))
      .catch(() => setIsAdmin(false));
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    const unsub = onValue(ref(database, "emergencyContacts"), (snap) => {
      // Don't overwrite what the admin is typing.
      if (dirty) return;
      const saved = normaliseGroups(snap.val());
      if (saved.length) {
        setGroups(saved);
        setFromDefaults(false);
      } else {
        setGroups(normaliseGroups(DEFAULT_EMERGENCY_CONTACTS));
        setFromDefaults(true);
      }
      setLoaded(true);
    });
    return () => unsub();
  }, [isAdmin, dirty]);

  function change(fn: (g: EmergencyGroup[]) => EmergencyGroup[]) {
    setGroups((prev) => fn(prev.map((g) => ({ ...g, contacts: [...g.contacts] }))));
    setDirty(true);
    setError("");
  }

  function setGroupField(gi: number, field: "category" | "icon", value: string) {
    change((g) => {
      g[gi] = { ...g[gi], [field]: value };
      return g;
    });
  }

  function setContactField(gi: number, ci: number, field: "name" | "number" | "sub", value: string) {
    change((g) => {
      g[gi].contacts[ci] = { ...g[gi].contacts[ci], [field]: value };
      return g;
    });
  }

  function addContact(gi: number) {
    change((g) => {
      g[gi].contacts.push({ id: newId(), name: "", number: "" });
      return g;
    });
  }

  function removeContact(gi: number, ci: number) {
    change((g) => {
      g[gi].contacts.splice(ci, 1);
      return g;
    });
  }

  function addGroup() {
    change((g) => [...g, { category: "", icon: "📞", contacts: [{ id: newId(), name: "", number: "" }] }]);
  }

  function removeGroup(gi: number) {
    const name = groups[gi]?.category || "this group";
    Alert.alert("Delete group", `Delete "${name}" and all its numbers?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () =>
          change((g) => {
            g.splice(gi, 1);
            return g;
          }),
      },
    ]);
  }

  async function save() {
    setError("");
    // Clean up and check before saving.
    const cleaned: EmergencyGroup[] = groups
      .map((g) => ({
        category: g.category.trim(),
        icon: g.icon.trim() || "📞",
        contacts: g.contacts
          .map((c) => ({
            id: c.id,
            name: c.name.trim(),
            number: c.number.replace(/[^\d+]/g, ""),
            ...(c.sub && c.sub.trim() ? { sub: c.sub.trim() } : {}),
          }))
          .filter((c) => c.name || c.number),
      }))
      .filter((g) => g.category || g.contacts.length);

    for (const g of cleaned) {
      if (!g.category) return setError("Every group needs a name (e.g. Campus Security).");
      if (!g.contacts.length) return setError(`"${g.category}" has no numbers. Add one or delete the group.`);
      for (const c of g.contacts) {
        if (!c.name) return setError(`A number in "${g.category}" is missing its name.`);
        if (c.number.replace(/\D/g, "").length < 3) {
          return setError(`"${c.name}" in "${g.category}" needs a valid phone number.`);
        }
      }
    }
    if (!cleaned.length) return setError("Add at least one group before saving.");

    setSaving(true);
    try {
      await set(ref(database, "emergencyContacts"), cleaned);
      setGroups(cleaned);
      setDirty(false);
      setFromDefaults(false);
      Alert.alert("Saved", "Emergency contacts are updated for everyone.");
    } catch (e: any) {
      setError(e?.message || "Couldn't save. Check your connection and try again.");
    }
    setSaving(false);
  }

  if (isAdmin === null) {
    return (
      <View style={s.center}>
        <ActivityIndicator color={GREEN} size="large" />
      </View>
    );
  }
  if (!isAdmin) {
    return (
      <View style={s.center}>
        <ShieldAlert size={40} color="#b3261e" />
        <Text style={s.muted}>Only admins can edit emergency contacts.</Text>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={s.link}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={s.container}>
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={() => router.back()}>
          <ChevronLeft size={20} color="#fff" strokeWidth={2.4} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Emergency contacts</Text>
        <TouchableOpacity
          style={[s.saveBtn, (!dirty || saving) && { opacity: 0.5 }]}
          onPress={save}
          disabled={!dirty || saving}
        >
          {saving ? <ActivityIndicator color={GREEN} size="small" /> : <Text style={s.saveText}>Save</Text>}
        </TouchableOpacity>
      </View>

      {!loaded ? (
        <View style={s.center}>
          <ActivityIndicator color={GREEN} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
          <Text style={s.intro}>
            Changes show on the Emergency Contacts screen for everyone as soon as you tap Save.
            {fromDefaults ? " These are the built-in numbers — saving makes them editable here from now on." : ""}
          </Text>
          {error ? <Text style={s.error}>{error}</Text> : null}
          {dirty ? <Text style={s.unsaved}>You have unsaved changes.</Text> : null}

          {groups.map((g, gi) => (
            <View key={gi} style={s.card}>
              <View style={s.groupRow}>
                <TextInput
                  style={[s.input, s.iconInput]}
                  value={g.icon}
                  onChangeText={(t) => setGroupField(gi, "icon", t)}
                  placeholder="🏥"
                  maxLength={4}
                />
                <TextInput
                  style={[s.input, { flex: 1, fontWeight: "800" }]}
                  value={g.category}
                  onChangeText={(t) => setGroupField(gi, "category", t)}
                  placeholder="Group name, e.g. Campus Security"
                  placeholderTextColor="#aaa"
                />
                <TouchableOpacity style={s.iconBtn} onPress={() => removeGroup(gi)}>
                  <Trash2 size={18} color="#b3261e" strokeWidth={2.2} />
                </TouchableOpacity>
              </View>

              {g.contacts.map((c, ci) => (
                <View key={c.id} style={s.contact}>
                  <View style={{ flex: 1, gap: 6 }}>
                    <TextInput
                      style={s.input}
                      value={c.name}
                      onChangeText={(t) => setContactField(gi, ci, "name", t)}
                      placeholder="Name, e.g. Main Gate Security"
                      placeholderTextColor="#aaa"
                    />
                    <TextInput
                      style={s.input}
                      value={c.number}
                      onChangeText={(t) => setContactField(gi, ci, "number", t)}
                      placeholder="Phone number, e.g. 08012345678"
                      placeholderTextColor="#aaa"
                      keyboardType="phone-pad"
                    />
                    <TextInput
                      style={s.input}
                      value={c.sub || ""}
                      onChangeText={(t) => setContactField(gi, ci, "sub", t)}
                      placeholder="Note (optional), e.g. 24 hours"
                      placeholderTextColor="#aaa"
                    />
                  </View>
                  <TouchableOpacity style={s.iconBtn} onPress={() => removeContact(gi, ci)}>
                    <Trash2 size={16} color="#999" strokeWidth={2.2} />
                  </TouchableOpacity>
                </View>
              ))}

              <TouchableOpacity style={s.addContact} onPress={() => addContact(gi)}>
                <Plus size={15} color={GREEN} strokeWidth={2.6} />
                <Text style={s.addContactText}>Add number</Text>
              </TouchableOpacity>
            </View>
          ))}

          <TouchableOpacity style={s.addGroup} onPress={addGroup}>
            <Plus size={18} color="#fff" strokeWidth={2.6} />
            <Text style={s.addGroupText}>Add group</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[s.bigSave, (!dirty || saving) && { opacity: 0.5 }]}
            onPress={save}
            disabled={!dirty || saving}
          >
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.bigSaveText}>Save changes</Text>}
          </TouchableOpacity>
        </ScrollView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F5" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  muted: { color: "#666", fontSize: 14, textAlign: "center" },
  link: { color: GREEN, fontWeight: "800" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: GREEN,
    paddingTop: 56,
    paddingBottom: 18,
    paddingHorizontal: 16,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { color: "#fff", fontSize: 19, fontWeight: "800" },
  saveBtn: { backgroundColor: "#fff", borderRadius: 18, paddingHorizontal: 16, paddingVertical: 8, minWidth: 64, alignItems: "center" },
  saveText: { color: GREEN, fontWeight: "800", fontSize: 14 },
  content: { padding: 16, paddingBottom: 60, width: "100%", maxWidth: 720, alignSelf: "center" },
  intro: { fontSize: 13, color: "#4a6b58", backgroundColor: "#EAF6EE", padding: 12, borderRadius: 12, lineHeight: 19, marginBottom: 12 },
  error: { color: "#b3261e", backgroundColor: "#fdecea", padding: 10, borderRadius: 10, fontSize: 13, marginBottom: 10, fontWeight: "600" },
  unsaved: { color: "#92400E", fontSize: 12, fontWeight: "700", marginBottom: 10 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
    shadowColor: "#0f2e1d",
    shadowOpacity: 0.06,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  groupRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  iconInput: { width: 52, textAlign: "center", fontSize: 18 },
  input: {
    borderWidth: 1.5,
    borderColor: "#e3e8e5",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#222",
    backgroundColor: "#fafcfb",
  },
  contact: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "#f1f4f2",
  },
  iconBtn: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "#f6f6f6" },
  addContact: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 10 },
  addContactText: { color: GREEN, fontWeight: "800", fontSize: 14 },
  addGroup: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#2e7d4f",
    borderRadius: 14,
    paddingVertical: 14,
    marginBottom: 12,
  },
  addGroupText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  bigSave: { backgroundColor: GREEN, borderRadius: 14, paddingVertical: 15, alignItems: "center" },
  bigSaveText: { color: "#fff", fontWeight: "800", fontSize: 16 },
});