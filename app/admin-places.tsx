// app/admin-places.tsx — admins edit every place on the map.
//
// Built-in places (lib/campusData.ts) are edited through placeOverrides, so
// changes go live without an app update. Community places (approved user
// submissions) are edited directly in approvedLocations. The database rules
// only let admins write to either; the role check below only decides what
// to show.
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import { get, onValue, ref, remove, update } from "firebase/database";
import { ChevronLeft, Crosshair, EyeOff, MapPin, Search, ShieldAlert } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { BUILDINGS } from "../lib/campusData";
import { auth, database } from "../lib/firebase";
import {
  applyOverrides,
  PLACE_CATEGORIES,
  resetPlaceOverride,
  savePlaceOverride,
  usePlaceOverrides,
} from "../lib/placeOverrides";

const GREEN = "#1a5c38";
type Tab = "builtin" | "community";

type Row = {
  key: string;
  id: string;
  kind: Tab;
  name: string;
  description: string;
  category: string;
  latitude: number;
  longitude: number;
  edited?: boolean;
  hidden?: boolean;
};

type Draft = {
  name: string;
  description: string;
  category: string;
  latitude: string;
  longitude: string;
  hidden: boolean;
};

export default function AdminPlacesScreen() {
  const router = useRouter();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>("builtin");
  const [search, setSearch] = useState("");
  const [community, setCommunity] = useState<Record<string, any>>({});
  const overrides = usePlaceOverrides();

  const [editing, setEditing] = useState<Row | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) return setIsAdmin(false);
    get(ref(database, `users/${uid}/role`))
      .then((s) => setIsAdmin(s.val() === "admin"))
      .catch(() => setIsAdmin(false));
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    return onValue(ref(database, "approvedLocations"), (s) => setCommunity(s.val() || {}));
  }, [isAdmin]);

  const builtinRows: Row[] = useMemo(
    () =>
      applyOverrides(BUILDINGS, overrides, true).map((b) => ({
        key: `b-${b.id}`,
        id: String(b.id),
        kind: "builtin" as const,
        name: b.name,
        description: b.description ?? "",
        category: b.category,
        latitude: b.latitude,
        longitude: b.longitude,
        edited: !!overrides[String(b.id)],
        hidden: !!overrides[String(b.id)]?.hidden,
      })),
    [overrides],
  );

  const communityRows: Row[] = useMemo(
    () =>
      Object.entries(community).map(([id, v]: any) => ({
        key: `c-${id}`,
        id,
        kind: "community" as const,
        name: v?.name ?? "(no name)",
        description: v?.description ?? "",
        category: v?.category ?? "",
        latitude: v?.latitude,
        longitude: v?.longitude,
      })),
    [community],
  );

  const q = search.trim().toLowerCase();
  const rows = (tab === "builtin" ? builtinRows : communityRows)
    .filter((r) => !q || r.name.toLowerCase().includes(q) || r.category.toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name));

  function openEditor(r: Row) {
    setEditing(r);
    setError("");
    setDraft({
      name: r.name,
      description: r.description,
      category: r.category,
      latitude: r.latitude != null ? String(r.latitude) : "",
      longitude: r.longitude != null ? String(r.longitude) : "",
      hidden: !!r.hidden,
    });
  }

  function close() {
    setEditing(null);
    setDraft(null);
  }

  async function useMyLocation() {
    setLocating(true);
    setError("");
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") throw new Error("Location permission was not granted.");
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setDraft((d) =>
        d && {
          ...d,
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
        },
      );
    } catch (e: any) {
      setError(e?.message || "Couldn't get your location.");
    }
    setLocating(false);
  }

  async function save() {
    if (!editing || !draft) return;
    const name = draft.name.trim();
    const lat = Number(draft.latitude);
    const lng = Number(draft.longitude);
    if (!name || name.length > 120) return setError("Enter a name (up to 120 characters).");
    if (!draft.category.trim()) return setError("Choose a category.");
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) return setError("Latitude must be a number between -90 and 90.");
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) return setError("Longitude must be a number between -180 and 180.");

    setSaving(true);
    setError("");
    try {
      const fields = {
        name,
        description: draft.description.trim().slice(0, 1000),
        category: draft.category.trim(),
        latitude: lat,
        longitude: lng,
      };
      if (editing.kind === "builtin") {
        await savePlaceOverride(editing.id, { ...fields, hidden: draft.hidden });
      } else {
        await update(ref(database, `approvedLocations/${editing.id}`), {
          ...fields,
          updatedAt: Date.now(),
        });
      }
      close();
    } catch (e: any) {
      setError(e?.message || "Couldn't save. Check that the latest database rules are deployed.");
    }
    setSaving(false);
  }

  function confirmReset() {
    if (!editing) return;
    const r = editing;
    Alert.alert("Reset to original?", `"${r.name}" goes back to how it was built into the app.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Reset",
        style: "destructive",
        onPress: () =>
          resetPlaceOverride(r.id)
            .then(close)
            .catch((e) => setError(e?.message || "Couldn't reset.")),
      },
    ]);
  }

  function confirmDelete() {
    if (!editing) return;
    const r = editing;
    Alert.alert("Delete this place?", `"${r.name}" will be removed from the map for everyone.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () =>
          remove(ref(database, `approvedLocations/${r.id}`))
            .then(close)
            .catch((e) => setError(e?.message || "Couldn't delete.")),
      },
    ]);
  }

  if (isAdmin === null) {
    return (
      <View style={[st.container, st.center]}>
        <ActivityIndicator color={GREEN} size="large" />
      </View>
    );
  }
  if (!isAdmin) {
    return (
      <View style={[st.container, st.center, { padding: 24 }]}>
        <ShieldAlert size={36} color="#c0392b" strokeWidth={2} />
        <Text style={st.deniedTitle}>Administrators only</Text>
        <TouchableOpacity onPress={() => router.replace("/home")} style={{ marginTop: 16 }}>
          <Text style={st.link}>Back to the map</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const categoryChoices = Array.from(
    new Set([...PLACE_CATEGORIES, ...(draft?.category ? [draft.category] : [])]),
  );

  return (
    <View style={st.container}>
      <View style={st.header}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/account"))}
          style={st.backBtn}
        >
          <ChevronLeft size={20} color="#fff" strokeWidth={2.4} />
        </TouchableOpacity>
        <Text style={st.headerTitle}>All Places</Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={st.tabRow}>
        {(
          [
            ["builtin", `Built-in (${builtinRows.length})`],
            ["community", `Community (${communityRows.length})`],
          ] as [Tab, string][]
        ).map(([k, label]) => (
          <TouchableOpacity key={k} style={[st.tab, tab === k && st.tabOn]} onPress={() => setTab(k)}>
            <Text style={[st.tabText, tab === k && { color: "#fff" }]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={st.searchBox}>
        <Search size={16} color="#888" strokeWidth={2.2} />
        <TextInput
          style={st.searchInput}
          placeholder="Search places"
          placeholderTextColor="#aaa"
          value={search}
          onChangeText={setSearch}
        />
      </View>

      <ScrollView contentContainerStyle={st.list} keyboardShouldPersistTaps="handled">
        {tab === "builtin" ? (
          <Text style={st.help}>
            Built-in places ship with the app. Your edits are saved online and appear for everyone
            immediately; "Reset" restores the original.
          </Text>
        ) : (
          <Text style={st.help}>Places submitted by students and approved by an admin.</Text>
        )}
        {rows.length === 0 ? <Text style={st.empty}>No places match.</Text> : null}
        {rows.map((r) => (
          <TouchableOpacity key={r.key} style={st.row} onPress={() => openEditor(r)} activeOpacity={0.8}>
            <MapPin size={18} color={r.hidden ? "#bbb" : GREEN} strokeWidth={2.2} />
            <View style={{ flex: 1 }}>
              <Text style={[st.rowName, r.hidden && { color: "#999" }]}>{r.name}</Text>
              <Text style={st.rowSub}>
                {r.category || "—"}
                {r.latitude != null ? ` · ${Number(r.latitude).toFixed(4)}, ${Number(r.longitude).toFixed(4)}` : ""}
              </Text>
            </View>
            {r.hidden ? (
              <View style={[st.badge, st.badgeGrey]}>
                <EyeOff size={11} color="#666" strokeWidth={2.4} />
                <Text style={[st.badgeText, { color: "#666" }]}>Hidden</Text>
              </View>
            ) : r.edited ? (
              <View style={st.badge}>
                <Text style={st.badgeText}>Edited</Text>
              </View>
            ) : null}
          </TouchableOpacity>
        ))}
        <View style={{ height: 40 }} />
      </ScrollView>

      <Modal visible={!!editing} transparent animationType="fade" onRequestClose={close}>
        <View style={st.backdrop}>
          <View style={st.sheet}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={st.sheetTitle}>
                Edit {editing?.kind === "builtin" ? "built-in place" : "community place"}
              </Text>
              {error ? <Text style={st.error}>{error}</Text> : null}

              <Text style={st.label}>Name</Text>
              <TextInput
                style={st.input}
                value={draft?.name ?? ""}
                onChangeText={(t) => setDraft((d) => d && { ...d, name: t })}
                maxLength={120}
              />

              <Text style={st.label}>Description</Text>
              <TextInput
                style={[st.input, { minHeight: 70, textAlignVertical: "top" }]}
                value={draft?.description ?? ""}
                onChangeText={(t) => setDraft((d) => d && { ...d, description: t })}
                multiline
                maxLength={1000}
              />

              <Text style={st.label}>Category</Text>
              <View style={st.chips}>
                {categoryChoices.map((c) => (
                  <TouchableOpacity
                    key={c}
                    style={[st.chip, draft?.category === c && st.chipOn]}
                    onPress={() => setDraft((d) => d && { ...d, category: c })}
                  >
                    <Text style={[st.chipText, draft?.category === c && { color: "#fff" }]}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={st.coordRow}>
                <View style={{ flex: 1 }}>
                  <Text style={st.label}>Latitude</Text>
                  <TextInput
                    style={st.input}
                    value={draft?.latitude ?? ""}
                    onChangeText={(t) => setDraft((d) => d && { ...d, latitude: t })}
                    keyboardType="numbers-and-punctuation"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={st.label}>Longitude</Text>
                  <TextInput
                    style={st.input}
                    value={draft?.longitude ?? ""}
                    onChangeText={(t) => setDraft((d) => d && { ...d, longitude: t })}
                    keyboardType="numbers-and-punctuation"
                  />
                </View>
              </View>
              <TouchableOpacity style={st.gpsBtn} onPress={useMyLocation} disabled={locating}>
                {locating ? (
                  <ActivityIndicator size="small" color={GREEN} />
                ) : (
                  <>
                    <Crosshair size={14} color={GREEN} strokeWidth={2.4} />
                    <Text style={st.gpsText}>Use my current location</Text>
                  </>
                )}
              </TouchableOpacity>

              {editing?.kind === "builtin" ? (
                <View style={st.switchRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={st.switchLabel}>Hide from the map</Text>
                    <Text style={st.switchSub}>For places that closed or were added by mistake.</Text>
                  </View>
                  <Switch
                    value={!!draft?.hidden}
                    onValueChange={(v) => setDraft((d) => d && { ...d, hidden: v })}
                    trackColor={{ true: GREEN }}
                  />
                </View>
              ) : null}

              <TouchableOpacity style={st.saveBtn} onPress={save} disabled={saving}>
                {saving ? <ActivityIndicator color="#fff" /> : <Text style={st.saveText}>Save changes</Text>}
              </TouchableOpacity>

              {editing?.kind === "builtin" && editing.edited ? (
                <TouchableOpacity style={st.secondaryBtn} onPress={confirmReset}>
                  <Text style={st.secondaryText}>Reset to original</Text>
                </TouchableOpacity>
              ) : null}
              {editing?.kind === "community" ? (
                <TouchableOpacity style={st.secondaryBtn} onPress={confirmDelete}>
                  <Text style={[st.secondaryText, { color: "#c0392b" }]}>Delete place</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={st.secondaryBtn} onPress={close}>
                <Text style={st.secondaryText}>Cancel</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const st = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F5" },
  center: { alignItems: "center", justifyContent: "center" },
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
  tabRow: { flexDirection: "row", gap: 8, padding: 12, backgroundColor: "#fff" },
  tab: { flex: 1, paddingVertical: 9, borderRadius: 18, backgroundColor: "#EAF6EE", alignItems: "center" },
  tabOn: { backgroundColor: GREEN },
  tabText: { fontSize: 13, fontWeight: "700", color: GREEN },
  searchBox: {
    flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#fff",
    marginHorizontal: 12, marginTop: 10, borderRadius: 12, paddingHorizontal: 12,
    borderWidth: 1, borderColor: "#e3e8e4",
  },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: 14, color: "#222" },
  list: { padding: 12 },
  help: { fontSize: 12, color: "#777", marginBottom: 10, lineHeight: 17 },
  empty: { textAlign: "center", color: "#999", marginTop: 30 },
  row: {
    flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#fff",
    borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: "#eef1ee",
  },
  rowName: { fontSize: 14, fontWeight: "700", color: "#222" },
  rowSub: { fontSize: 12, color: "#888", marginTop: 2 },
  badge: {
    flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#EAF6EE",
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8,
  },
  badgeGrey: { backgroundColor: "#f0f0f0" },
  badgeText: { fontSize: 10, fontWeight: "800", color: GREEN },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: 16 },
  sheet: {
    backgroundColor: "#fff", borderRadius: 16, padding: 18, maxHeight: "92%",
    width: "100%", maxWidth: 520, alignSelf: "center",
  },
  sheetTitle: { fontSize: 18, fontWeight: "800", color: "#222", marginBottom: 8 },
  error: { color: "#c0392b", fontSize: 13, marginBottom: 8 },
  label: { fontSize: 12, fontWeight: "700", color: "#555", marginTop: 10, marginBottom: 4 },
  input: {
    borderWidth: 1, borderColor: "#e0e0e0", borderRadius: 10, paddingHorizontal: 12,
    paddingVertical: 10, fontSize: 14, color: "#222",
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: "#EAF6EE" },
  chipOn: { backgroundColor: GREEN },
  chipText: { fontSize: 12, fontWeight: "700", color: GREEN, textTransform: "capitalize" },
  coordRow: { flexDirection: "row", gap: 10 },
  gpsBtn: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10, alignSelf: "flex-start" },
  gpsText: { color: GREEN, fontWeight: "700", fontSize: 13 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 16 },
  switchLabel: { fontSize: 14, fontWeight: "700", color: "#222" },
  switchSub: { fontSize: 12, color: "#888", marginTop: 2 },
  saveBtn: { backgroundColor: GREEN, borderRadius: 12, paddingVertical: 13, alignItems: "center", marginTop: 18 },
  saveText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  secondaryBtn: { paddingVertical: 12, alignItems: "center" },
  secondaryText: { color: "#555", fontWeight: "700", fontSize: 14 },
  deniedTitle: { fontSize: 18, fontWeight: "800", color: "#222", marginTop: 12 },
  link: { color: GREEN, fontWeight: "700" },
});