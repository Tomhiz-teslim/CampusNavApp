import { useRouter } from "expo-router";
import { get, onValue, ref, remove, update } from "firebase/database";
import { Ban, Check, Flag, Search, UserMinus, X } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { auth, database } from "../lib/firebase";
import { ReportModal } from "../components/ReportModal";
import {
  blockUser as blockUserInDb,
  REPORT_REASONS,
  submitReport,
  unblockUser as unblockUserInDb,
} from "../lib/moderation";

const GREEN = "#1a5c38";

export default function ManageFriendsScreen() {
  const router = useRouter();
  const me = auth.currentUser?.uid ?? "";

  const [myName, setMyName] = useState("");
  const [friends, setFriends] = useState<any[]>([]);
  const [sent, setSent] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [blocked, setBlocked] = useState<any[]>([]);
  const [photos, setPhotos] = useState<Record<string, string | null>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState("");
  const [reporting, setReporting] = useState<{ uid: string; name: string } | null>(null);

  useEffect(() => {
    if (!me) return;

    const unsubMe = onValue(ref(database, `users/${me}`), (snap) => {
      const d = snap.val();
      if (d) setMyName(d.fullName || d.name || "");
    });

    const unsubFriends = onValue(ref(database, `friends/${me}`), (snap) => {
      const data = snap.val() || {};
      const all = Object.entries(data).map(([uid, v]: any) => ({ uid, ...v }));
      setFriends(all.filter((f) => f.status === "accepted"));
      setSent(all.filter((f) => f.status === "pending_sent"));
      setLoading(false);
    });

    const unsubRequests = onValue(ref(database, `friendRequests/${me}`), (snap) => {
      const data = snap.val() || {};
      setRequests(
        Object.entries(data)
          .filter(([, v]: any) => v.status === "pending")
          .map(([uid, v]: any) => ({ uid, ...v })),
      );
    });

    const unsubBlocked = onValue(ref(database, `blocks/${me}`), (snap) => {
      const data = snap.val() || {};
      setBlocked(
        Object.entries(data)
          .map(([uid, v]: any) => ({ uid, ...(typeof v === "object" ? v : {}) }))
          .sort((a, b) => (b.blockedAt || 0) - (a.blockedAt || 0)),
      );
    });

    return () => {
      unsubMe();
      unsubFriends();
      unsubRequests();
      unsubBlocked();
    };
  }, [me]);

  // Load profile photos for anyone we don't have one for yet.
  useEffect(() => {
    const uids = [...friends, ...sent, ...requests].map((p) => p.uid);
    uids
      .filter((uid) => !(uid in photos))
      .forEach((uid) => {
        get(ref(database, `publicProfiles/${uid}/photoBase64`))
          .then((s) => setPhotos((prev) => ({ ...prev, [uid]: s.val() || null })))
          .catch(() => setPhotos((prev) => ({ ...prev, [uid]: null })));
      });
  }, [friends, sent, requests]);

  async function run(key: string, errorTitle: string, task: () => Promise<void>) {
    setBusy(key);
    try {
      await task();
    } catch (e: any) {
      Alert.alert(errorTitle, e?.message || "Something went wrong. Please try again.");
    }
    setBusy("");
  }

  function removeFriend(uid: string, name: string) {
    Alert.alert("Remove friend", `Remove ${name} from your friends?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () =>
          run(`rm-${uid}`, "Couldn't remove friend", () =>
            update(ref(database), {
              [`friends/${me}/${uid}`]: null,
              [`friends/${uid}/${me}`]: null,
            }),
          ),
      },
    ]);
  }

  function blockUser(uid: string, name: string) {
    Alert.alert(
      `Block ${name}?`,
      "They will be removed from your friends, can't send you requests or find you in search, and you won't see each other on the map.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block",
          style: "destructive",
          onPress: () =>
            run(`bl-${uid}`, "Couldn't block this user", () => blockUserInDb(me, uid, name)),
        },
      ],
    );
  }

  function unblockUser(uid: string, name: string) {
    Alert.alert(`Unblock ${name}?`, "They'll be able to find you and send requests again.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Unblock",
        onPress: () =>
          run(`ub-${uid}`, "Couldn't unblock", () => unblockUserInDb(me, uid)),
      },
    ]);
  }

  function cancelSent(uid: string) {
    run(`cx-${uid}`, "Couldn't cancel request", () =>
      update(ref(database), {
        [`friends/${me}/${uid}`]: null,
        [`friendRequests/${uid}/${me}`]: null,
      }),
    );
  }

  function acceptRequest(uid: string, name: string, username: string) {
    run(`ac-${uid}`, "Couldn't accept request", async () => {
      await update(ref(database, `friends/${me}/${uid}`), {
        name,
        username,
        status: "accepted",
        acceptedAt: Date.now(),
      });
      await update(ref(database, `friends/${uid}/${me}`), {
        name: myName,
        username: "",
        status: "accepted",
        acceptedAt: Date.now(),
      });
      await remove(ref(database, `friendRequests/${me}/${uid}`));
    });
  }

  function declineRequest(uid: string) {
    run(`dc-${uid}`, "Couldn't decline request", () =>
      remove(ref(database, `friendRequests/${me}/${uid}`)),
    );
  }

  const q = search.trim().toLowerCase();
  const shownFriends = useMemo(
    () =>
      friends
        .filter((f) => !q || (f.name || "").toLowerCase().includes(q))
        .sort((a, b) => (a.name || "").localeCompare(b.name || "")),
    [friends, q],
  );

  function Avatar({ uid, name }: { uid: string; name: string }) {
    const photo = photos[uid];
    return photo ? (
      <Image source={{ uri: `data:image/jpeg;base64,${photo}` }} style={styles.avatar} />
    ) : (
      <View style={[styles.avatar, styles.avatarFallback]}>
        <Text style={styles.avatarText}>{(name || "?")[0].toUpperCase()}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backIcon}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Manage Friends</Text>
        <View style={{ width: 36 }} />
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={GREEN} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {requests.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>FRIEND REQUESTS ({requests.length})</Text>
              <View style={styles.card}>
                {requests.map((r, i) => (
                  <View key={r.uid} style={[styles.row, i > 0 && styles.rowBorder]}>
                    <Avatar uid={r.uid} name={r.name} />
                    <View style={styles.info}>
                      <Text style={styles.name} numberOfLines={1}>{r.name}</Text>
                      <Text style={styles.sub}>Wants to be your friend</Text>
                    </View>
                    <TouchableOpacity
                      style={styles.acceptBtn}
                      disabled={!!busy}
                      onPress={() => acceptRequest(r.uid, r.name, r.username || r.email || "")}
                    >
                      <Check size={16} color="#fff" strokeWidth={2.8} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.declineBtn}
                      disabled={!!busy}
                      onPress={() => declineRequest(r.uid)}
                    >
                      <X size={16} color="#777" strokeWidth={2.8} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.blockIconBtn}
                      disabled={!!busy}
                      onPress={() => blockUser(r.uid, r.name)}
                    >
                      <Ban size={16} color="#c0392b" strokeWidth={2.4} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.blockIconBtn}
                      disabled={!!busy}
                      onPress={() => setReporting({ uid: r.uid, name: r.name })}
                      accessibilityLabel={`Report ${r.name}`}
                    >
                      <Flag size={15} color="#c0392b" strokeWidth={2.4} />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            </>
          )}

          <Text style={styles.sectionTitle}>MY FRIENDS ({friends.length})</Text>
          {friends.length > 4 && (
            <View style={styles.searchBar}>
              <Search size={16} color="#64748B" strokeWidth={2.2} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search friends…"
                placeholderTextColor="#999"
                value={search}
                onChangeText={setSearch}
              />
              {search.length > 0 && (
                <TouchableOpacity onPress={() => setSearch("")}>
                  <X size={16} color="#64748B" strokeWidth={2.4} />
                </TouchableOpacity>
              )}
            </View>
          )}
          <View style={styles.card}>
            {shownFriends.length === 0 ? (
              <Text style={styles.empty}>
                {friends.length === 0
                  ? "No friends yet. Add people from the Friends tab on the map."
                  : "No friends match your search."}
              </Text>
            ) : (
              shownFriends.map((f, i) => (
                <View key={f.uid} style={[styles.row, i > 0 && styles.rowBorder]}>
                  <Avatar uid={f.uid} name={f.name} />
                  <View style={styles.info}>
                    <Text style={styles.name} numberOfLines={1}>{f.name}</Text>
                    {f.username ? (
                      <Text style={styles.sub} numberOfLines={1}>@{f.username}</Text>
                    ) : null}
                  </View>
                  <TouchableOpacity
                    style={styles.removeBtn}
                    disabled={!!busy}
                    onPress={() => removeFriend(f.uid, f.name)}
                  >
                    {busy === `rm-${f.uid}` ? (
                      <ActivityIndicator size="small" color="#555" />
                    ) : (
                      <>
                        <UserMinus size={14} color="#555" strokeWidth={2.4} />
                        <Text style={styles.removeText}>Remove</Text>
                      </>
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.blockBtn}
                    disabled={!!busy}
                    onPress={() => blockUser(f.uid, f.name)}
                  >
                    {busy === `bl-${f.uid}` ? (
                      <ActivityIndicator size="small" color="#c0392b" />
                    ) : (
                      <>
                        <Ban size={14} color="#c0392b" strokeWidth={2.4} />
                        <Text style={styles.blockText}>Block</Text>
                      </>
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.blockIconBtn}
                    disabled={!!busy}
                    onPress={() => setReporting({ uid: f.uid, name: f.name })}
                    accessibilityLabel={`Report ${f.name}`}
                  >
                    <Flag size={15} color="#c0392b" strokeWidth={2.4} />
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>

          {sent.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>SENT REQUESTS ({sent.length})</Text>
              <View style={styles.card}>
                {sent.map((s, i) => (
                  <View key={s.uid} style={[styles.row, i > 0 && styles.rowBorder]}>
                    <Avatar uid={s.uid} name={s.name} />
                    <View style={styles.info}>
                      <Text style={styles.name} numberOfLines={1}>{s.name}</Text>
                      <Text style={styles.sub}>Waiting for them to accept</Text>
                    </View>
                    <TouchableOpacity
                      style={styles.removeBtn}
                      disabled={!!busy}
                      onPress={() => cancelSent(s.uid)}
                    >
                      <Text style={styles.removeText}>Cancel</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            </>
          )}

          <Text style={styles.sectionTitle}>BLOCKED ({blocked.length})</Text>
          <View style={styles.card}>
            {blocked.length === 0 ? (
              <Text style={styles.empty}>You haven't blocked anyone.</Text>
            ) : (
              blocked.map((b, i) => (
                <View key={b.uid} style={[styles.row, i > 0 && styles.rowBorder]}>
                  <View style={[styles.avatar, styles.avatarBlocked]}>
                    <Ban size={18} color="#c0392b" strokeWidth={2.2} />
                  </View>
                  <View style={styles.info}>
                    <Text style={styles.name} numberOfLines={1}>{b.name || "Blocked user"}</Text>
                    <Text style={styles.sub}>Can't see you or contact you</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.removeBtn}
                    disabled={!!busy}
                    onPress={() => unblockUser(b.uid, b.name || "this user")}
                  >
                    {busy === `ub-${b.uid}` ? (
                      <ActivityIndicator size="small" color="#555" />
                    ) : (
                      <Text style={styles.removeText}>Unblock</Text>
                    )}
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>

          <View style={{ height: 40 }} />
        </ScrollView>
      )}

      <ReportModal
        visible={!!reporting}
        onClose={() => setReporting(null)}
        title={`Report ${reporting?.name || "this user"}`}
        subtitle="Why are you reporting this person?"
        reasons={REPORT_REASONS.user}
        onSubmit={async (reason, description) => {
          if (!reporting) return;
          await submitReport({
            targetType: "user",
            targetId: reporting.uid,
            targetUserId: reporting.uid,
            targetName: reporting.name,
            reason,
            description,
          });
          const who = reporting;
          setReporting(null);
          Alert.alert(
            "Report sent",
            `Thanks — our moderators will review it. Do you also want to block ${who.name}?`,
            [
              { text: "Not now", style: "cancel" },
              { text: "Block", style: "destructive", onPress: () => blockUser(who.uid, who.name) },
            ],
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F5" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: GREEN,
    paddingTop: 56,
    paddingBottom: 16,
    paddingHorizontal: 16,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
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
    marginTop: 18,
    marginBottom: 8,
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#f0f0f0",
  },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 12 },
  rowBorder: { borderTopWidth: 1, borderTopColor: "#f2f2f2" },
  avatar: { width: 42, height: 42, borderRadius: 21, marginRight: 12 },
  avatarFallback: {
    backgroundColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarBlocked: {
    backgroundColor: "#fdecea",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  info: { flex: 1, marginRight: 8 },
  name: { fontSize: 15, fontWeight: "700", color: "#1a1a1a" },
  sub: { fontSize: 12, color: "#888", marginTop: 2 },
  empty: {
    fontSize: 13,
    color: "#aaa",
    textAlign: "center",
    paddingVertical: 20,
  },
  removeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 18,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  removeText: { fontSize: 12, fontWeight: "700", color: "#555" },
  blockBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderColor: "#f1c0bb",
    backgroundColor: "#fdf3f2",
    borderRadius: 18,
    paddingHorizontal: 11,
    paddingVertical: 7,
    marginLeft: 6,
  },
  blockText: { fontSize: 12, fontWeight: "700", color: "#c0392b" },
  blockIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#fdf3f2",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 6,
  },
  acceptBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
  },
  declineBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#f3f3f3",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 6,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#eee",
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  searchInput: { flex: 1, fontSize: 14, color: "#222", padding: 0 },
});