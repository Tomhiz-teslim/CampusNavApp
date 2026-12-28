// app/campus-admins.tsx — main admin only: Ambassadors.
//
// See every ambassador, what school they look after, when they were last
// active and exactly what they've done (activity log), without having to ask
// them. Make someone an ambassador (also from Admin → Users), change what they
// can do, or remove them. Ambassadors can't open this page or see the log
// (database.rules.json).
import { router, useLocalSearchParams } from "expo-router";
import { get, limitToLast, onValue, query, ref } from "firebase/database";
import { ChevronLeft, Eye, Pencil, Plus, Trash2, X } from "lucide-react-native";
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
import {
  AdminLogEntry,
  CAMPUS_PERMISSIONS,
  CampusAdmin,
  CampusPermission,
  removeCampusAdmin,
  saveCampusAdmin,
} from "../lib/campusAdmin";
import { auth, database } from "../lib/firebase";
import { UNIVERSITIES, UniversityId, universityIdFromProfile } from "../lib/universities";

const WEEK = 7 * 24 * 3600e3;
const shortName = (id: string) => UNIVERSITIES.find((u) => u.id === id)?.shortName || id;

function when(ts?: number) {
  if (!ts) return "never";
  return new Date(ts).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

type Draft = {
  uid: string;
  name: string;
  universityId: UniversityId;
  permissions: Partial<Record<CampusPermission, boolean>>;
  addedAt?: number;
};

export default function AmbassadorsScreen() {
  // Opened from Admin → Users → "Make ambassador" with ?uid=…
  const params = useLocalSearchParams<{ uid?: string }>();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [admins, setAdmins] = useState<Record<string, CampusAdmin>>({});
  const [users, setUsers] = useState<Record<string, any>>({});
  const [presence, setPresence] = useState<Record<string, any>>({});
  const [log, setLog] = useState<AdminLogEntry[]>([]);
  const [logUni, setLogUni] = useState<UniversityId | "all">("all");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [userQuery, setUserQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [openedFromParam, setOpenedFromParam] = useState(false);

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) return setIsAdmin(false);
    get(ref(database, `users/${uid}/role`))
      .then((s) => setIsAdmin(s.val() === "admin"))
      .catch(() => setIsAdmin(false));
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    const stops = [
      onValue(ref(database, "campusAdmins"), (s) => setAdmins(s.val() || {}), () => {}),
      onValue(ref(database, "users"), (s) => setUsers(s.val() || {}), () => {}),
      onValue(ref(database, "presence"), (s) => setPresence(s.val() || {}), () => {}),
      onValue(
        query(ref(database, "adminLog"), limitToLast(300)),
        (s) => {
          const v = s.val() || {};
          setLog(
            Object.entries(v)
              .map(([id, e]: any) => ({ id, ...e }))
              .sort((a: any, b: any) => (b.at || 0) - (a.at || 0)),
          );
        },
        () => {},
      ),
    ];
    return () => stops.forEach((s) => s());
  }, [isAdmin]);

  function startDraft(uid: string) {
    const existing = admins[uid];
    const u = users[uid] || {};
    setDraft(
      existing
        ? {
            uid,
            name: existing.name,
            universityId: existing.universityId,
            permissions: { ...(existing.permissions || {}) },
            addedAt: existing.addedAt,
          }
        : {
            uid,
            name: u.fullName || u.username || u.email || "Ambassador",
            // Start with the school the student picked themselves.
            universityId: universityIdFromProfile(u),
            permissions: { events: true },
          },
    );
  }

  // Coming from the Users tab: open that person straight away.
  useEffect(() => {
    const uid = typeof params.uid === "string" ? params.uid : "";
    if (!uid || openedFromParam || !users[uid]) return;
    setOpenedFromParam(true);
    startDraft(uid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.uid, users, admins, openedFromParam]);

  const lastActive = (uid: string) => {
    const p = presence[uid];
    if (p?.online === true) return "Online now";
    const t = Math.max(Number(p?.lastSeen) || 0, Number(users[uid]?.lastActiveAt) || 0);
    return `Last active ${when(t)}`;
  };
  const weekCount = (uid: string) =>
    log.filter((e) => e.uid === uid && e.at >= Date.now() - WEEK).length;
  const recentOf = (uid: string) => log.filter((e) => e.uid === uid).slice(0, 3);

  const userMatches = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    return Object.entries(users)
      .filter(([, u]: any) =>
        [u.fullName, u.username, u.email].some(
          (v) => typeof v === "string" && v.toLowerCase().includes(q),
        ),
      )
      .slice(0, 8);
  }, [users, userQuery]);

  const shownLog = log.filter((e) => logUni === "all" || e.universityId === logUni).slice(0, 100);

  async function saveDraft() {
    if (!draft?.uid) return;
    setSaving(true);
    try {
      await saveCampusAdmin(draft.uid, {
        universityId: draft.universityId,
        name: draft.name,
        permissions: draft.permissions,
        addedAt: draft.addedAt,
      });
      setDraft(null);
      setUserQuery("");
    } catch (e: any) {
      Alert.alert("Couldn't save", e?.message || "Please try again.");
    }
    setSaving(false);
  }

  function confirmRemove(uid: string, name: string) {
    Alert.alert("Remove ambassador?", `${name} will no longer be able to manage their school.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () =>
          removeCampusAdmin(uid).catch((e) =>
            Alert.alert("Couldn't remove", e?.message || "Please try again."),
          ),
      },
    ]);
  }

  if (isAdmin === null) {
    return (
      <View style={[s.root, s.center]}>
        <ActivityIndicator color="#1a5c38" />
      </View>
    );
  }
  if (!isAdmin) {
    return (
      <View style={[s.root, s.center]}>
        <Text style={s.muted}>Only the main admin can open this page.</Text>
      </View>
    );
  }

  const list = (Object.entries(admins) as [string, CampusAdmin][]).sort(
    (a, b) => (b[1].addedAt || 0) - (a[1].addedAt || 0),
  );

  return (
    <View style={s.root}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={s.back}>
          <ChevronLeft size={24} color="#fff" strokeWidth={2.4} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Ambassadors</Text>
        <TouchableOpacity
          style={s.addBtn}
          onPress={() =>
            setDraft({ uid: "", name: "", universityId: "ui", permissions: { events: true } })
          }
        >
          <Plus size={16} color="#1a5c38" strokeWidth={2.6} />
          <Text style={s.addBtnText}>Add</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={s.content}>
        {list.length === 0 ? (
          <Text style={s.muted}>
            No ambassadors yet. Tap Add, or open Admin → Users and tap "Make ambassador" on someone.
          </Text>
        ) : (
          list.map(([uid, a]) => {
            const recent = recentOf(uid);
            return (
              <View key={uid} style={s.card}>
                <View style={s.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.name}>{a.name}</Text>
                    <Text style={s.sub}>
                      {lastActive(uid)} · {weekCount(uid)} action
                      {weekCount(uid) === 1 ? "" : "s"} this week
                    </Text>
                  </View>
                  <View style={s.uniPill}>
                    <Text style={s.uniPillText}>{shortName(a.universityId)}</Text>
                  </View>
                </View>
                <View style={s.permRow}>
                  {CAMPUS_PERMISSIONS.filter((p) => a.permissions?.[p.key]).map((p) => (
                    <View key={p.key} style={s.perm}>
                      <Text style={s.permText}>{p.label}</Text>
                    </View>
                  ))}
                </View>

                {/* What they've done lately */}
                <View style={s.recent}>
                  {recent.length === 0 ? (
                    <Text style={s.recentEmpty}>No activity yet.</Text>
                  ) : (
                    recent.map((e) => (
                      <Text key={e.id} style={s.recentText} numberOfLines={1}>
                        • {e.action}
                        {e.target ? ` "${e.target}"` : ""} · {when(e.at)}
                      </Text>
                    ))
                  )}
                </View>

                <View style={s.actions}>
                  <TouchableOpacity
                    style={s.action}
                    onPress={() => router.push(`/ambassador?preview=${uid}` as any)}
                  >
                    <Eye size={15} color="#1a5c38" strokeWidth={2.4} />
                    <Text style={s.actionText}>View as them</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={s.action} onPress={() => startDraft(uid)}>
                    <Pencil size={15} color="#1a5c38" strokeWidth={2.4} />
                    <Text style={s.actionText}>Edit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={s.action} onPress={() => confirmRemove(uid, a.name)}>
                    <Trash2 size={15} color="#c0392b" strokeWidth={2.4} />
                    <Text style={[s.actionText, { color: "#c0392b" }]}>Remove</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}

        <Text style={s.section}>ACTIVITY LOG</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {[{ id: "all" as const, label: "All schools" }, ...UNIVERSITIES.map((u) => ({ id: u.id, label: u.shortName }))].map(
            (c) => (
              <TouchableOpacity
                key={c.id}
                style={[s.chip, logUni === c.id && s.chipOn]}
                onPress={() => setLogUni(c.id)}
              >
                <Text style={[s.chipText, logUni === c.id && { color: "#fff" }]}>{c.label}</Text>
              </TouchableOpacity>
            ),
          )}
        </ScrollView>
        <View style={[s.card, { marginTop: 10 }]}>
          {shownLog.length === 0 ? (
            <Text style={s.muted}>Nothing yet.</Text>
          ) : (
            shownLog.map((e) => (
              <View key={e.id} style={s.logRow}>
                <Text style={s.logText}>
                  <Text style={{ fontWeight: "800" }}>{e.name}</Text> ({shortName(e.universityId)}) ·{" "}
                  {e.action}
                  {e.target ? ` "${e.target}"` : ""}
                </Text>
                <Text style={s.logWhen}>{when(e.at)}</Text>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {/* Make ambassador / edit */}
      <Modal visible={!!draft} transparent animationType="fade" onRequestClose={() => setDraft(null)}>
        <View style={s.backdrop}>
          <View style={s.sheet}>
            <View style={s.sheetHead}>
              <Text style={s.sheetTitle}>
                {draft?.addedAt ? "Edit ambassador" : "Make ambassador"}
              </Text>
              <TouchableOpacity onPress={() => setDraft(null)}>
                <X size={20} color="#555" strokeWidth={2.4} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 520 }} keyboardShouldPersistTaps="handled">
              {draft && !draft.uid ? (
                <>
                  <Text style={s.label}>Who? (name, username or email)</Text>
                  <TextInput
                    style={s.input}
                    value={userQuery}
                    onChangeText={setUserQuery}
                    placeholder="Search accounts"
                    autoCapitalize="none"
                  />
                  {userMatches.map(([uid, u]: any) => (
                    <TouchableOpacity key={uid} style={s.userRow} onPress={() => startDraft(uid)}>
                      <Text style={s.userName}>{u.fullName || u.username || "No name"}</Text>
                      <Text style={s.userSub}>
                        {u.email} · {shortName(universityIdFromProfile(u))}
                        {admins[uid] ? " · already an ambassador" : ""}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </>
              ) : draft ? (
                <>
                  <Text style={s.label}>Ambassador</Text>
                  <Text style={s.chosen}>{draft.name}</Text>

                  <Text style={s.label}>School they look after</Text>
                  <View style={s.uniWrap}>
                    {UNIVERSITIES.map((u) => (
                      <TouchableOpacity
                        key={u.id}
                        style={[s.chip, draft.universityId === u.id && s.chipOn]}
                        onPress={() => setDraft({ ...draft, universityId: u.id })}
                      >
                        <Text style={[s.chipText, draft.universityId === u.id && { color: "#fff" }]}>
                          {u.shortName}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text style={s.label}>What they can do</Text>
                  {CAMPUS_PERMISSIONS.map((p) => (
                    <View key={p.key} style={s.permSwitch}>
                      <View style={{ flex: 1 }}>
                        <Text style={s.userName}>{p.label}</Text>
                        <Text style={s.userSub}>{p.sub}</Text>
                      </View>
                      <Switch
                        value={!!draft.permissions[p.key]}
                        onValueChange={(v) =>
                          setDraft({ ...draft, permissions: { ...draft.permissions, [p.key]: v } })
                        }
                        trackColor={{ false: "#ddd", true: "#a8d5bb" }}
                        thumbColor={draft.permissions[p.key] ? "#1a5c38" : "#aaa"}
                      />
                    </View>
                  ))}
                  <Text style={s.note}>
                    Ambassadors can only manage their own school. You stay the only admin.
                  </Text>
                </>
              ) : null}
            </ScrollView>
            {draft?.uid ? (
              <TouchableOpacity style={[s.save, saving && { opacity: 0.6 }]} disabled={saving} onPress={saveDraft}>
                {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.saveText}>Save</Text>}
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F7F5" },
  center: { alignItems: "center", justifyContent: "center", padding: 24 },
  header: {
    backgroundColor: "#1a5c38",
    paddingTop: 52,
    paddingBottom: 16,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  back: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  headerTitle: { flex: 1, color: "#fff", fontSize: 20, fontWeight: "800" },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#fff",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  addBtnText: { color: "#1a5c38", fontWeight: "800", fontSize: 13 },
  content: { padding: 16, paddingBottom: 40, width: "100%", maxWidth: 640, alignSelf: "center" },
  muted: { color: "#777", fontSize: 13.5, textAlign: "center", paddingVertical: 12 },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 14, marginBottom: 12 },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  name: { fontSize: 15.5, fontWeight: "800", color: "#111" },
  sub: { fontSize: 12, color: "#666", marginTop: 2 },
  uniPill: { backgroundColor: "#eaf5ee", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  uniPillText: { color: "#1a5c38", fontWeight: "800", fontSize: 11.5 },
  permRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  perm: { backgroundColor: "#f1f5f2", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  permText: { fontSize: 11.5, fontWeight: "700", color: "#333" },
  recent: { marginTop: 10, backgroundColor: "#f8faf8", borderRadius: 10, padding: 10, gap: 3 },
  recentText: { fontSize: 12.5, color: "#333" },
  recentEmpty: { fontSize: 12.5, color: "#888" },
  actions: { flexDirection: "row", gap: 8, marginTop: 12 },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1.5,
    borderColor: "#e3e8e4",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  actionText: { fontSize: 12.5, fontWeight: "700", color: "#1a5c38" },
  section: { fontSize: 11, fontWeight: "800", color: "#8a978f", letterSpacing: 1, marginTop: 14, marginBottom: 10 },
  chip: { borderRadius: 12, borderWidth: 1.5, borderColor: "#cfd8d3", paddingHorizontal: 11, paddingVertical: 5, backgroundColor: "#fff" },
  chipOn: { backgroundColor: "#1a5c38", borderColor: "#1a5c38" },
  chipText: { fontSize: 12.5, fontWeight: "700", color: "#1f2937" },
  logRow: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#f0f0f0" },
  logText: { fontSize: 13, color: "#222", lineHeight: 18 },
  logWhen: { fontSize: 11, color: "#888", marginTop: 2 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "center", alignItems: "center", padding: 16 },
  sheet: { width: "100%", maxWidth: 460, backgroundColor: "#fff", borderRadius: 18, padding: 16 },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  sheetTitle: { fontSize: 17, fontWeight: "800", color: "#111" },
  label: { fontSize: 12, fontWeight: "800", color: "#5b6b62", marginTop: 12, marginBottom: 6 },
  input: { borderWidth: 1.5, borderColor: "#e3e8e4", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14.5 },
  userRow: { paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: "#f0f0f0" },
  userName: { fontSize: 14, fontWeight: "700", color: "#222" },
  userSub: { fontSize: 12, color: "#777", marginTop: 1 },
  chosen: { fontSize: 15, fontWeight: "800", color: "#1a5c38" },
  uniWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  permSwitch: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  note: { fontSize: 12, color: "#777", marginTop: 8 },
  save: { marginTop: 14, backgroundColor: "#1a5c38", borderRadius: 12, paddingVertical: 13, alignItems: "center" },
  saveText: { color: "#fff", fontWeight: "800", fontSize: 15 },
});