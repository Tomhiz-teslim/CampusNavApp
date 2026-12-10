// app/moderation.tsx — administrator moderation dashboard (web + Android).
//
// Access control is enforced by database.rules.json: only accounts whose
// users/{uid}/role is "admin" can read reports, userStatus, moderationLog or
// supportMessages, or write moderation records. The role check below only
// decides what to render.
import { useRouter } from "expo-router";
import { get, limitToLast, onValue, query, ref, update } from "firebase/database";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Flag,
  History,
  LifeBuoy,
  ShieldAlert,
  Trash2,
  Users,
} from "lucide-react-native";
import type { ComponentType } from "react";
import { useEffect, useMemo, useState } from "react";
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
import { USING_FALLBACK_CONTACT } from "../lib/legal";
import {
  isRestricted,
  liftRestriction,
  removablePath,
  removeReportedContent,
  resolveReport,
  restrictUser,
  type Report,
  type ReportStatus,
  type UserStatus,
} from "../lib/moderation";

type Tab = "reports" | "offenders" | "restricted" | "support" | "log";
const GREEN = "#1a5c38";

function when(ts?: number) {
  if (!ts) return "—";
  return new Date(ts).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

/** Flattens new-style reports/{pushId} and legacy reports/{serviceId}/{uid}. */
function parseReports(raw: any, legacyStatus: any): Report[] {
  const out: Report[] = [];
  Object.entries(raw || {}).forEach(([key, v]: any) => {
    if (v && typeof v === "object" && typeof v.reporterId === "string") {
      out.push({ id: key, ...v });
    } else if (v && typeof v === "object") {
      // Legacy shape written by the old listing report button
      Object.entries(v).forEach(([uid, r]: any) => {
        if (!r || typeof r !== "object" || !r.reason) return;
        const id = `${key}__${uid}`;
        out.push({
          id,
          legacy: true,
          targetType: "service",
          targetId: key,
          targetName: r.serviceName ?? null,
          reason: r.reason,
          reporterId: uid,
          createdAt: r.createdAt ?? 0,
          status: (legacyStatus?.[id]?.status as ReportStatus) ?? "open",
        });
      });
    }
  });
  return out.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export default function ModerationScreen() {
  const router = useRouter();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>("reports");
  const [filter, setFilter] = useState<ReportStatus>("open");
  const [reports, setReports] = useState<Report[]>([]);
  const [statuses, setStatuses] = useState<Record<string, UserStatus>>({});
  const [log, setLog] = useState<any[]>([]);
  const [support, setSupport] = useState<any[]>([]);
  const [users, setUsers] = useState<Record<string, any>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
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
    let rawReports: any = {};
    let legacy: any = {};
    const onErr = (e: any) => setError(e?.message || "Permission denied — check database rules.");
    const u1 = onValue(ref(database, "reports"), (s) => {
      rawReports = s.val();
      setReports(parseReports(rawReports, legacy));
    }, onErr);
    const u2 = onValue(ref(database, "legacyReportStatus"), (s) => {
      legacy = s.val() || {};
      setReports(parseReports(rawReports, legacy));
    }, onErr);
    const u3 = onValue(ref(database, "userStatus"), (s) => setStatuses(s.val() || {}), onErr);
    const u4 = onValue(query(ref(database, "moderationLog"), limitToLast(100)), (s) => {
      const d = s.val() || {};
      setLog(Object.entries(d).map(([id, v]: any) => ({ id, ...v })).sort((a, b) => b.at - a.at));
    }, onErr);
    const u5 = onValue(ref(database, "supportMessages"), (s) => {
      const d = s.val() || {};
      setSupport(
        Object.entries(d)
          .map(([id, v]: any) => ({ id, ...v }))
          .sort((a: any, b: any) => (b.submittedAt || 0) - (a.submittedAt || 0)),
      );
    }, onErr);
    get(ref(database, "users")).then((s) => setUsers(s.val() || {})).catch(() => {});
    return () => [u1, u2, u3, u4, u5].forEach((u) => u());
  }, [isAdmin]);

  // Reports per reported user → repeat offenders
  const offenders = useMemo(() => {
    const m: Record<string, { uid: string; total: number; open: number; actioned: number; last: number; reasons: Record<string, number> }> = {};
    reports.forEach((r) => {
      const uid = r.targetUserId;
      if (!uid) return;
      const o = (m[uid] ||= { uid, total: 0, open: 0, actioned: 0, last: 0, reasons: {} });
      o.total++;
      if (r.status === "open") o.open++;
      if (r.status === "actioned") o.actioned++;
      o.last = Math.max(o.last, r.createdAt || 0);
      o.reasons[r.reason] = (o.reasons[r.reason] || 0) + 1;
    });
    return Object.values(m).sort((a, b) => b.total - a.total);
  }, [reports]);

  const shown = reports.filter((r) => r.status === filter);
  const nameOf = (uid?: string | null) =>
    uid ? users[uid]?.fullName || users[uid]?.name || users[uid]?.email || uid.slice(0, 8) : "—";

  async function act(key: string, fn: () => Promise<any>, done: string) {
    setBusy(key);
    try {
      await fn();
      setNote("");
      setExpanded(null);
      Alert.alert("Done", done);
    } catch (e: any) {
      Alert.alert("Action failed", e?.message || "Please try again.");
    }
    setBusy("");
  }

  function confirmThen(title: string, msg: string, run: () => void, destructive = true) {
    Alert.alert(title, msg, [
      { text: "Cancel", style: "cancel" },
      { text: "Confirm", style: destructive ? "destructive" : "default", onPress: run },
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
        <Text style={st.muted}>You don't have permission to view this page.</Text>
        <TouchableOpacity onPress={() => router.replace("/home")} style={{ marginTop: 16 }}>
          <Text style={st.link}>Back to the map</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const tabs: { key: Tab; label: string; Icon: ComponentType<any>; count?: number }[] = [
    { key: "reports", label: "Reports", Icon: Flag, count: reports.filter((r) => r.status === "open").length },
    { key: "offenders", label: "Offenders", Icon: Users },
    { key: "restricted", label: "Restricted", Icon: Ban, count: Object.keys(statuses).length },
    { key: "support", label: "Support", Icon: LifeBuoy, count: support.filter((m) => m.status === "open").length },
    { key: "log", label: "Log", Icon: History },
  ];

  return (
    <View style={st.container}>
      <View style={st.header}>
        <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace("/account"))} style={st.backBtn}>
          <ChevronLeft size={20} color="#fff" strokeWidth={2.4} />
        </TouchableOpacity>
        <Text style={st.headerTitle}>Moderation</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.tabBar} contentContainerStyle={{ paddingHorizontal: 10 }}>
        {tabs.map((t) => (
          <TouchableOpacity key={t.key} style={[st.tab, tab === t.key && st.tabOn]} onPress={() => setTab(t.key)}>
            <t.Icon size={14} color={tab === t.key ? "#fff" : GREEN} strokeWidth={2.4} />
            <Text style={[st.tabText, tab === t.key && { color: "#fff" }]}>
              {t.label}
              {t.count ? ` (${t.count})` : ""}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
        {error ? (
          <View style={st.warn}>
            <AlertTriangle size={14} color="#9a6700" strokeWidth={2.4} />
            <Text style={st.warnText}>{error}</Text>
          </View>
        ) : null}
        {USING_FALLBACK_CONTACT ? (
          <View style={st.warn}>
            <AlertTriangle size={14} color="#9a6700" strokeWidth={2.4} />
            <Text style={st.warnText}>
              EXPO_PUBLIC_SUPPORT_EMAIL is not set — the app is still using the fallback personal
              email address in its policies.
            </Text>
          </View>
        ) : null}

        {/* ── REPORTS ── */}
        {tab === "reports" && (
          <>
            <View style={st.filterRow}>
              {(["open", "actioned", "dismissed"] as ReportStatus[]).map((f) => (
                <TouchableOpacity key={f} style={[st.chip, filter === f && st.chipOn]} onPress={() => setFilter(f)}>
                  <Text style={[st.chipText, filter === f && { color: "#fff" }]}>
                    {f[0].toUpperCase() + f.slice(1)} ({reports.filter((r) => r.status === f).length})
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {shown.length === 0 ? <Text style={st.empty}>No {filter} reports.</Text> : null}
            {shown.map((r) => {
              const open = expanded === r.id;
              const prior = r.targetUserId ? reports.filter((x) => x.targetUserId === r.targetUserId).length : 0;
              const restricted = r.targetUserId ? isRestricted(statuses[r.targetUserId]) : false;
              return (
                <View key={r.id} style={st.card}>
                  <TouchableOpacity onPress={() => { setExpanded(open ? null : r.id); setNote(""); }} activeOpacity={0.8}>
                    <View style={st.rowBetween}>
                      <Text style={st.badge}>{r.targetType.toUpperCase()}{r.legacy ? " · LEGACY" : ""}</Text>
                      <Text style={st.small}>{when(r.createdAt)}</Text>
                    </View>
                    <Text style={st.cardTitle}>{r.reason}</Text>
                    <Text style={st.cardSub} numberOfLines={open ? undefined : 1}>
                      {r.targetName || r.targetId}
                      {r.targetUserId ? ` · user: ${nameOf(r.targetUserId)}` : ""}
                    </Text>
                    {prior > 1 ? <Text style={st.repeat}>⚠ {prior} reports against this user{restricted ? " · currently restricted" : ""}</Text> : null}
                  </TouchableOpacity>

                  {open && (
                    <View style={{ marginTop: 10 }}>
                      {r.description ? <Text style={st.detail}>Reporter's note: {r.description}</Text> : null}
                      {r.contentPreview ? (
                        <View style={st.preview}>
                          <Text style={st.previewLabel}>Reported content</Text>
                          <Text style={st.detail}>{r.contentPreview}</Text>
                        </View>
                      ) : null}
                      <Text style={st.small}>Reporter: {nameOf(r.reporterId)} · Target ID: {r.targetId}</Text>
                      {r.resolutionNote ? <Text style={st.small}>Resolution: {r.resolutionNote} ({when(r.resolvedAt)})</Text> : null}

                      {r.status === "open" && (
                        <>
                          <TextInput
                            style={st.noteInput}
                            placeholder="Moderator note (recorded in the log)"
                            placeholderTextColor="#aaa"
                            value={note}
                            onChangeText={setNote}
                            multiline
                          />
                          <View style={st.actions}>
                            <ActionBtn
                              label="Dismiss"
                              Icon={CheckCircle2}
                              busy={busy === `d-${r.id}`}
                              onPress={() => act(`d-${r.id}`, () => resolveReport(r, "dismissed", note), "Report dismissed.")}
                            />
                            {removablePath(r) ? (
                              <ActionBtn
                                label="Remove content"
                                Icon={Trash2}
                                danger
                                busy={busy === `rm-${r.id}`}
                                onPress={() =>
                                  confirmThen("Remove content?", `This deletes ${removablePath(r)}.`, () =>
                                    act(`rm-${r.id}`, () => removeReportedContent(r, note), "Content removed."),
                                  )
                                }
                              />
                            ) : null}
                            {r.targetUserId ? (
                              <>
                                <ActionBtn
                                  label="Suspend 7 days"
                                  Icon={Clock}
                                  danger
                                  busy={busy === `s-${r.id}`}
                                  onPress={() =>
                                    confirmThen("Suspend for 7 days?", `${nameOf(r.targetUserId)} won't be able to post, message or share location.`, () =>
                                      act(`s-${r.id}`, async () => {
                                        await restrictUser(r.targetUserId!, "suspended", note || r.reason, 7);
                                        await resolveReport(r, "actioned", `Suspended 7 days. ${note}`);
                                      }, "User suspended."),
                                    )
                                  }
                                />
                                <ActionBtn
                                  label="Ban"
                                  Icon={Ban}
                                  danger
                                  busy={busy === `b-${r.id}`}
                                  onPress={() =>
                                    confirmThen("Ban permanently?", `${nameOf(r.targetUserId)} will be locked out of CampusNav.`, () =>
                                      act(`b-${r.id}`, async () => {
                                        await restrictUser(r.targetUserId!, "banned", note || r.reason);
                                        await resolveReport(r, "actioned", `Banned. ${note}`);
                                      }, "User banned."),
                                    )
                                  }
                                />
                              </>
                            ) : null}
                            <ActionBtn
                              label="Mark actioned"
                              Icon={CheckCircle2}
                              busy={busy === `a-${r.id}`}
                              onPress={() => act(`a-${r.id}`, () => resolveReport(r, "actioned", note), "Marked as actioned.")}
                            />
                          </View>
                        </>
                      )}
                    </View>
                  )}
                </View>
              );
            })}
          </>
        )}

        {/* ── REPEAT OFFENDERS ── */}
        {tab === "offenders" && (
          <>
            <Text style={st.help}>Users ranked by number of reports against them.</Text>
            {offenders.length === 0 ? <Text style={st.empty}>No reported users yet.</Text> : null}
            {offenders.map((o) => {
              const status = statuses[o.uid];
              return (
                <View key={o.uid} style={st.card}>
                  <View style={st.rowBetween}>
                    <Text style={st.cardTitle}>{nameOf(o.uid)}</Text>
                    <Text style={[st.badge, o.total >= 3 && { backgroundColor: "#fdecea", color: "#c0392b" }]}>{o.total} reports</Text>
                  </View>
                  <Text style={st.cardSub}>
                    {o.open} open · {o.actioned} actioned · last {when(o.last)}
                  </Text>
                  <Text style={st.small}>
                    {Object.entries(o.reasons).map(([k, n]) => `${k} ×${n}`).join(" · ")}
                  </Text>
                  {status ? <Text style={st.repeat}>{status.type === "banned" ? "Banned" : `Suspended until ${when(status.until ?? 0)}`}</Text> : null}
                </View>
              );
            })}
          </>
        )}

        {/* ── RESTRICTED USERS ── */}
        {tab === "restricted" && (
          <>
            {Object.keys(statuses).length === 0 ? <Text style={st.empty}>No suspended or banned accounts.</Text> : null}
            {(Object.entries(statuses) as [string, UserStatus][]).map(([uid, s]) => (
              <View key={uid} style={st.card}>
                <View style={st.rowBetween}>
                  <Text style={st.cardTitle}>{nameOf(uid)}</Text>
                  <Text style={st.badge}>{s.type === "banned" ? "BANNED" : isRestricted(s) ? "SUSPENDED" : "EXPIRED"}</Text>
                </View>
                {s.type === "suspended" ? <Text style={st.cardSub}>Until {when(s.until ?? 0)}</Text> : null}
                {s.reason ? <Text style={st.small}>Reason: {s.reason}</Text> : null}
                <Text style={st.small}>By {nameOf(s.by)} on {when(s.at)}</Text>
                <View style={st.actions}>
                  <ActionBtn
                    label="Lift restriction"
                    Icon={CheckCircle2}
                    busy={busy === `l-${uid}`}
                    onPress={() =>
                      confirmThen("Lift restriction?", "The user will regain full access.", () =>
                        act(`l-${uid}`, () => liftRestriction(uid), "Restriction lifted."), false,
                      )
                    }
                  />
                </View>
              </View>
            ))}
          </>
        )}

        {/* ── SUPPORT INBOX ── */}
        {tab === "support" && (
          <>
            {support.length === 0 ? <Text style={st.empty}>No support messages.</Text> : null}
            {support.map((m) => (
              <View key={m.id} style={st.card}>
                <View style={st.rowBetween}>
                  <Text style={st.badge}>{(m.category || "general").toUpperCase()}</Text>
                  <Text style={st.small}>{when(m.submittedAt)}</Text>
                </View>
                <Text style={st.detail}>{m.message}</Text>
                <Text style={st.small}>From: {m.userEmail || nameOf(m.userId)} · {m.status}</Text>
                {m.status === "open" ? (
                  <View style={st.actions}>
                    <ActionBtn
                      label="Mark resolved"
                      Icon={CheckCircle2}
                      busy={busy === `sm-${m.id}`}
                      onPress={() =>
                        act(`sm-${m.id}`, () => update(ref(database, `supportMessages/${m.id}`), { status: "resolved", resolvedAt: Date.now() }), "Marked resolved.")
                      }
                    />
                  </View>
                ) : null}
              </View>
            ))}
          </>
        )}

        {/* ── ACTION LOG ── */}
        {tab === "log" && (
          <>
            {log.length === 0 ? <Text style={st.empty}>No moderation actions recorded yet.</Text> : null}
            {log.map((l) => (
              <View key={l.id} style={st.logRow}>
                <Text style={st.logAction}>{String(l.action).replace(/_/g, " ")}</Text>
                <Text style={st.small}>
                  {when(l.at)} · by {nameOf(l.adminId)}
                  {l.targetUserId ? ` · user ${nameOf(l.targetUserId)}` : ""}
                  {l.path ? ` · ${l.path}` : ""}
                </Text>
                {l.note ? <Text style={st.small}>“{l.note}”</Text> : null}
              </View>
            ))}
          </>
        )}
        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

function ActionBtn({
  label,
  Icon,
  onPress,
  danger,
  busy,
}: {
  label: string;
  Icon: ComponentType<any>;
  onPress: () => void;
  danger?: boolean;
  busy?: boolean;
}) {
  return (
    <TouchableOpacity style={[st.actBtn, danger && st.actBtnDanger]} onPress={onPress} disabled={busy}>
      {busy ? (
        <ActivityIndicator size="small" color={danger ? "#c0392b" : GREEN} />
      ) : (
        <>
          <Icon size={13} color={danger ? "#c0392b" : GREEN} strokeWidth={2.4} />
          <Text style={[st.actText, danger && { color: "#c0392b" }]}>{label}</Text>
        </>
      )}
    </TouchableOpacity>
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
  tabBar: { flexGrow: 0, backgroundColor: "#fff", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#eee" },
  tab: {
    flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8,
    borderRadius: 18, marginHorizontal: 4, backgroundColor: "#EAF6EE",
  },
  tabOn: { backgroundColor: GREEN },
  tabText: { fontSize: 13, fontWeight: "700", color: GREEN },
  content: { padding: 14 },
  filterRow: { flexDirection: "row", gap: 8, marginBottom: 12, flexWrap: "wrap" },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: "#fff", borderWidth: 1, borderColor: "#dde7e0" },
  chipOn: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { fontSize: 12, fontWeight: "700", color: "#444" },
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: "#eef1ee" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  badge: {
    fontSize: 10, fontWeight: "800", color: GREEN, backgroundColor: "#EAF6EE",
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: "hidden",
  },
  cardTitle: { fontSize: 15, fontWeight: "800", color: "#222", marginTop: 6 },
  cardSub: { fontSize: 13, color: "#555", marginTop: 2 },
  small: { fontSize: 11.5, color: "#888", marginTop: 4 },
  repeat: { fontSize: 12, color: "#c0392b", fontWeight: "700", marginTop: 6 },
  detail: { fontSize: 13, color: "#333", lineHeight: 19, marginTop: 4 },
  preview: { backgroundColor: "#f7f7f7", borderRadius: 8, padding: 10, marginTop: 8 },
  previewLabel: { fontSize: 10, fontWeight: "800", color: "#999", letterSpacing: 0.5 },
  noteInput: {
    borderWidth: 1, borderColor: "#e0e0e0", borderRadius: 10, padding: 10, minHeight: 60,
    marginTop: 10, fontSize: 13, color: "#333", textAlignVertical: "top",
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  actBtn: {
    flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8,
    borderRadius: 10, backgroundColor: "#EAF6EE", minHeight: 34,
  },
  actBtnDanger: { backgroundColor: "#fdecea" },
  actText: { fontSize: 12.5, fontWeight: "700", color: GREEN },
  empty: { textAlign: "center", color: "#999", marginTop: 30, fontSize: 14 },
  help: { fontSize: 12, color: "#777", marginBottom: 10 },
  warn: { flexDirection: "row", gap: 8, backgroundColor: "#fff8e1", borderRadius: 10, padding: 10, marginBottom: 10, alignItems: "flex-start" },
  warnText: { flex: 1, fontSize: 12, color: "#9a6700" },
  logRow: { backgroundColor: "#fff", borderRadius: 10, padding: 12, marginBottom: 8 },
  logAction: { fontSize: 13, fontWeight: "800", color: "#333", textTransform: "capitalize" },
  deniedTitle: { fontSize: 18, fontWeight: "800", color: "#222", marginTop: 12 },
  muted: { fontSize: 14, color: "#777", marginTop: 6, textAlign: "center" },
  link: { color: GREEN, fontWeight: "700" },
});