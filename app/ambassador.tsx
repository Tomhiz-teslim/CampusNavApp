// app/ambassador.tsx — an ambassador's panel for their own school.
//
// Ambassadors open it from their Account page. It's the admin panel locked to
// their university, with only the tabs the main admin allowed (Events,
// Places). The main admin can open /ambassador?preview=<their uid> from the
// Ambassadors page to see exactly what that person sees.
import { router, useLocalSearchParams } from "expo-router";
import { get, onValue, ref } from "firebase/database";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { CampusAdmin, useMyCampusAdmin } from "../lib/campusAdmin";
import { auth, database } from "../lib/firebase";
import { AdminPanel } from "./account";

export default function AmbassadorScreen() {
  const params = useLocalSearchParams<{ preview?: string }>();
  const previewUid = typeof params.preview === "string" ? params.preview : "";
  const mine = useMyCampusAdmin();
  const [preview, setPreview] = useState<{ record: CampusAdmin | null; loaded: boolean }>({
    record: null,
    loaded: !previewUid,
  });

  // "View as ambassador": only the main admin may do this.
  useEffect(() => {
    if (!previewUid) return;
    const uid = auth.currentUser?.uid;
    if (!uid) return setPreview({ record: null, loaded: true });
    let stop: (() => void) | undefined;
    get(ref(database, `users/${uid}/role`))
      .then((s) => {
        if (s.val() !== "admin") return setPreview({ record: null, loaded: true });
        stop = onValue(
          ref(database, `campusAdmins/${previewUid}`),
          (snap) => setPreview({ record: snap.val(), loaded: true }),
          () => setPreview({ record: null, loaded: true }),
        );
      })
      .catch(() => setPreview({ record: null, loaded: true }));
    return () => stop?.();
  }, [previewUid]);

  const state = previewUid ? preview : mine;

  if (!state.loaded) {
    return (
      <View style={s.center}>
        <ActivityIndicator color="#1a5c38" />
      </View>
    );
  }
  if (!state.record) {
    return (
      <View style={s.center}>
        <Text style={s.text}>This page is only for CampusNav ambassadors.</Text>
        <TouchableOpacity style={s.btn} onPress={() => router.back()}>
          <Text style={s.btnText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }
  const r = state.record;
  return (
    <AdminPanel
      // Re-mount if the main admin previews someone else.
      key={previewUid || "me"}
      scope={{
        universityId: r.universityId,
        name: r.name,
        permissions: r.permissions || {},
        preview: !!previewUid,
        previewUid: previewUid || undefined,
      }}
    />
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: "#F5F7F5" },
  text: { fontSize: 15, color: "#444", textAlign: "center" },
  btn: { marginTop: 14, backgroundColor: "#1a5c38", borderRadius: 12, paddingHorizontal: 18, paddingVertical: 10 },
  btnText: { color: "#fff", fontWeight: "800" },
});