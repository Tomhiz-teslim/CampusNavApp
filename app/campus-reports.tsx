// app/campus-reports.tsx — an ambassador's reports for their own school.
//
// Lists reports students at their school sent (reports/{id}.universityId).
// They can dismiss a report, or remove the reported Lost & Found post or
// event when they also have that permission. Bans and anything about users
// stay with the main admin (app/moderation.tsx). The main admin can preview
// with ?preview=<ambassador uid>.
import { router, useLocalSearchParams } from "expo-router";
import { equalTo, get, onValue, orderByChild, query, ref, remove, update } from "firebase/database";
import { ChevronLeft } from "lucide-react-native";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { CampusAdmin, logAdminAction, useMyCampusAdmin } from "../lib/campusAdmin";
import { auth, database } from "../lib/firebase";
import type { Report } from "../lib/moderation";
import { UNIVERSITIES } from "../lib/universities";

function when(ts?: number) {
  if (!ts) return "";
  return new Date(ts).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function CampusReportsScreen() {
  const params = useLocalSearchParams<{ preview?: string }>();
  const previewUid = typeof params.preview === "string" ? params.preview : "";
  const mine = useMyCampusAdmin();
  const [previewRec, setPreviewRec] = useState<CampusAdmin | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [showClosed, setShowClosed] = useState(false);

  // Main admin previewing an ambassador.
  useEffect(() => {
    if (!previewUid) return;
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    get(ref(database, `users/${uid}/role`)).then(async (s) => {
      if (s.val() !== "admin") return;
      const r = await get(ref(database, `campusAdmins/${previewUid}`));
      setPreviewRec(r.val());
    });
  }, [previewUid]);

  const rec = previewUid ? previewRec : mine.record;
  const uniId = rec?.universityId;

  useEffect(() => {
    if (!uniId) return;
    return onValue(
      query(ref(database, "reports"), orderByChild("universityId"), equalTo(uniId)),
      (snap) => {
        const v = snap.val() || {};
        setReports(
          Object.entries(v)
            .map(([id, r]: any) => ({ id, ...r }))
            .sort((a: any, b: any) => (b.createdAt || 0) - (a.createdAt || 0)),
        );
        setLoading(false);
      },
      () => setLoading(false),
    );
  }, [uniId]);

  if (!previewUid && mine.loaded && !mine.record) {
    return (
      <View style={s.center}>
        <Text style={s.muted}>This page is only for CampusNav ambassadors.</Text>
      </View>
    );
  }
  if (!rec) {
    return (
      <View style={s.center}>
        <ActivityIndicator color="#1a5c38" />
      </View>
    );
  }

  const uniName = UNIVERSITIES.find((u) => u.id === rec.universityId)?.shortName || "";
  const shown = reports.filter((r) => (showClosed ? r.status !== "open" : r.status === "open"));

  // Which reported content this ambassador may remove.
  const removePathFor = (r: Report): string | null => {
    if (r.targetType === "lostfound" && rec.permissions?.lostfound) return `lostFoundItems/${r.targetId}`;
    if (r.targetType === "event" && rec.permissions?.events) return `events/${r.targetId}`;
    return null;
  };

  async function close(r: Report, status: "dismissed" | "actioned", note: string) {
    await update(ref(database, `reports/${r.id}`), {
      status,
      resolvedAt: Date.now(),
      resolvedBy: auth.currentUser?.uid || "",
      resolutionNote: note,
    });
    if (!previewUid) {
      logAdminAction({
        name: rec!.name,
        universityId: rec!.universityId,
        action: status === "dismissed" ? "dismissed report" : "removed reported content",
        target: r.targetName || r.reason,
      });
    }
  }

  function run(id: string, fn: () => Promise<void>) {
    setBusy(id);
    fn()
      .catch((e) => Alert.alert("Couldn't do that", e?.message || "Please try again."))
      .finally(() => setBusy(""));
  }

  return (
    <View style={s.root}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={s.back}>
          <ChevronLeft size={24} color="#fff" strokeWidth={2.4} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={s.headerTitle}>{uniName} reports</Text>
          <Text style={s.headerSub}>
            {previewUid ? "Viewing as ambassador" : "Reports from students at your school"}
          </Text>
        </View>
      </View>

      <View style={s.toggleRow}>
        {[
          { v: false, label: "Open" },
          { v: true, label: "Closed" },
        ].map((t) => (
          <TouchableOpacity
            key={t.label}
            style={[s.chip, showClosed === t.v && s.chipOn]}
            onPress={() => setShowClosed(t.v)}
          >
            <Text style={[s.chipText, showClosed === t.v && { color: "#fff" }]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={s.content}>
        {loading ? (
          <ActivityIndicator color="#1a5c38" style={{ marginTop: 30 }} />
        ) : shown.length === 0 ? (
          <Text style={s.muted}>{showClosed ? "No closed reports." : "No open reports. 🎉"}</Text>
        ) : (
          shown.map((r) => {
            const path = removePathFor(r);
            return (
              <View key={r.id} style={s.card}>
                <View style={s.cardTop}>
                  <View style={s.typePill}>
                    <Text style={s.typePillText}>{r.targetType}</Text>
                  </View>
                  <Text style={s.when}>{when(r.createdAt)}</Text>
                </View>
                <Text style={s.reason}>{r.reason}</Text>
                {r.targetName ? <Text style={s.meta}>About: {r.targetName}</Text> : null}
                {r.description ? <Text style={s.desc}>{r.description}</Text> : null}
                {r.contentPreview ? (
                  <Text style={s.preview} numberOfLines={4}>
                    "{r.contentPreview}"
                  </Text>
                ) : null}

                {r.status === "open" ? (
                  <View style={s.actions}>
                    <TouchableOpacity
                      style={s.action}
                      disabled={!!busy}
                      onPress={() => run(`d-${r.id}`, () => close(r, "dismissed", "Dismissed by ambassador"))}
                    >
                      <Text style={s.actionText}>Dismiss</Text>
                    </TouchableOpacity>
                    {path ? (
                      <TouchableOpacity
                        style={[s.action, { borderColor: "#f3c4bf" }]}
                        disabled={!!busy}
                        onPress={() =>
                          Alert.alert("Remove it?", "The reported post will be deleted for everyone.", [
                            { text: "Cancel", style: "cancel" },
                            {
                              text: "Remove",
                              style: "destructive",
                              onPress: () =>
                                run(`r-${r.id}`, async () => {
                                  await remove(ref(database, path));
                                  await close(r, "actioned", "Removed by ambassador");
                                }),
                            },
                          ])
                        }
                      >
                        <Text style={[s.actionText, { color: "#c0392b" }]}>Remove post</Text>
                      </TouchableOpacity>
                    ) : null}
                    {busy.endsWith(r.id) ? <ActivityIndicator color="#1a5c38" /> : null}
                  </View>
                ) : (
                  <Text style={s.meta}>
                    {r.status === "dismissed" ? "Dismissed" : "Actioned"} {when(r.resolvedAt)}
                  </Text>
                )}
              </View>
            );
          })
        )}
        <Text style={s.foot}>
          Reports about a person (harassment, scams, bans) are handled by the CampusNav team.
        </Text>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F7F5" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: "#F5F7F5" },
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
  headerTitle: { color: "#fff", fontSize: 20, fontWeight: "800" },
  headerSub: { color: "rgba(255,255,255,0.8)", fontSize: 12, marginTop: 2 },
  toggleRow: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  chip: { borderRadius: 12, borderWidth: 1.5, borderColor: "#cfd8d3", paddingHorizontal: 12, paddingVertical: 6, backgroundColor: "#fff" },
  chipOn: { backgroundColor: "#1a5c38", borderColor: "#1a5c38" },
  chipText: { fontSize: 13, fontWeight: "700", color: "#1f2937" },
  content: { padding: 16, paddingBottom: 40, width: "100%", maxWidth: 640, alignSelf: "center" },
  muted: { color: "#777", fontSize: 14, textAlign: "center", paddingVertical: 20 },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 14, marginBottom: 12 },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  typePill: { backgroundColor: "#fdecea", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  typePillText: { color: "#b3261e", fontWeight: "800", fontSize: 11, textTransform: "capitalize" },
  when: { fontSize: 11.5, color: "#888" },
  reason: { fontSize: 15, fontWeight: "800", color: "#111", marginTop: 8 },
  meta: { fontSize: 12.5, color: "#666", marginTop: 4 },
  desc: { fontSize: 13.5, color: "#333", marginTop: 6, lineHeight: 19 },
  preview: { fontSize: 13, color: "#555", marginTop: 6, fontStyle: "italic", backgroundColor: "#f7f7f7", borderRadius: 8, padding: 8 },
  actions: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  action: { borderWidth: 1.5, borderColor: "#d7e6dc", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 },
  actionText: { fontSize: 13, fontWeight: "800", color: "#1a5c38" },
  foot: { fontSize: 12, color: "#888", textAlign: "center", marginTop: 10 },
});