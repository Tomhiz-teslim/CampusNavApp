import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

// Default reasons kept for the original service-listing usage.
const REASONS = [
  "Wrong or misleading information",
  "Scam or fraud",
  "Inappropriate content",
  "Business no longer exists",
  "Something else",
];

/**
 * Generic two-step report sheet: pick a reason, optionally describe what
 * happened, then submit. Used for users, messages, listings, Lost & Found
 * posts, events and campus locations. `onSubmit` may return a promise; the
 * sheet shows a spinner and any error until it settles.
 */
export function ReportModal({
  visible,
  onClose,
  onSubmit,
  title = "Report this listing",
  subtitle = "What's wrong with it?",
  reasons = REASONS,
}: {
  visible: boolean;
  onClose: () => void;
  onSubmit: (reason: string, description: string) => void | Promise<void>;
  title?: string;
  subtitle?: string;
  reasons?: string[];
}) {
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!visible) {
      setReason(null);
      setDetails("");
      setSending(false);
      setError("");
    }
  }, [visible]);

  async function send() {
    if (!reason) return;
    setSending(true);
    setError("");
    try {
      await onSubmit(reason, details.trim());
    } catch (e: any) {
      setError(e?.message || "Could not send your report. Try again.");
    }
    setSending(false);
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <Pressable style={s.sheet} onPress={() => {}}>
            <Text style={s.title}>{title}</Text>
            {!reason ? (
              <>
                <Text style={s.sub}>{subtitle}</Text>
                <ScrollView style={{ maxHeight: 360 }}>
                  {reasons.map((r) => (
                    <TouchableOpacity key={r} style={s.row} onPress={() => setReason(r)} activeOpacity={0.7}>
                      <Text style={s.rowText}>{r}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </>
            ) : (
              <>
                <TouchableOpacity onPress={() => setReason(null)} disabled={sending}>
                  <Text style={s.chosen}>Reason: {reason}  ·  change</Text>
                </TouchableOpacity>
                <TextInput
                  style={s.input}
                  placeholder="Add details (optional) — what happened, when, anything that helps us review it"
                  placeholderTextColor="#aaa"
                  value={details}
                  onChangeText={setDetails}
                  multiline
                  maxLength={1000}
                  editable={!sending}
                />
                <Text style={s.privacy}>
                  Reports are confidential — the person or poster isn't told who reported them.
                </Text>
                {error ? <Text style={s.error}>{error}</Text> : null}
                <TouchableOpacity style={s.submit} onPress={send} disabled={sending}>
                  {sending ? <ActivityIndicator color="#fff" /> : <Text style={s.submitText}>Send report</Text>}
                </TouchableOpacity>
              </>
            )}
            <TouchableOpacity style={s.cancel} onPress={onClose} disabled={sending}>
              <Text style={s.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: "#fff", borderTopLeftRadius: 22, borderTopRightRadius: 22,
    padding: 20, paddingBottom: 32,
  },
  title: { fontSize: 17, fontWeight: "800", color: "#1a1a1a" },
  sub: { fontSize: 13, color: "#888", marginTop: 2, marginBottom: 10 },
  row: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#f0f0f0" },
  rowText: { fontSize: 15, color: "#333", fontWeight: "500" },
  chosen: { fontSize: 13, color: "#1a5c38", fontWeight: "700", marginTop: 6, marginBottom: 10 },
  input: {
    borderWidth: 1.5, borderColor: "#e0e0e0", borderRadius: 12, padding: 12,
    minHeight: 96, textAlignVertical: "top", fontSize: 14, color: "#333",
  },
  privacy: { fontSize: 11, color: "#999", marginTop: 8 },
  error: { fontSize: 13, color: "#c0392b", marginTop: 8 },
  submit: {
    backgroundColor: "#1a5c38", borderRadius: 12, height: 48,
    alignItems: "center", justifyContent: "center", marginTop: 14,
  },
  submitText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  cancel: { alignItems: "center", paddingTop: 16 },
  cancelText: { fontSize: 15, color: "#888", fontWeight: "600" },
});