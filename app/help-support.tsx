import { useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  TextInput,
  Linking,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useRouter } from "expo-router";
import { auth, database } from "../lib/firebase";
import { ref, push, set } from "firebase/database";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Mail,
  MessageCircle,
} from "lucide-react-native";

import { CONTACT, UNILAG_DISCLAIMER_SHORT } from "../lib/legal";

// ── Contact channels ─────────────────────────────────────────────────────
// Configured in lib/legal.ts via EXPO_PUBLIC_SUPPORT_EMAIL /
// EXPO_PUBLIC_PRIVACY_EMAIL / EXPO_PUBLIC_COPYRIGHT_EMAIL /
// EXPO_PUBLIC_SUPPORT_WHATSAPP (see .env.example).
const SUPPORT_EMAIL = CONTACT.supportEmail;
const SUPPORT_WHATSAPP = CONTACT.whatsapp;

// Request types. Each is stored with the message so admins can triage them
// in the Moderation → Support tab, and picks the right email inbox.
const CATEGORIES = [
  { key: "general", label: "General enquiry", email: CONTACT.supportEmail },
  { key: "technical", label: "Technical problem", email: CONTACT.supportEmail },
  { key: "privacy", label: "Privacy request or complaint", email: CONTACT.privacyEmail },
  { key: "abuse", label: "Report abuse or harassment", email: CONTACT.supportEmail },
  { key: "fraud", label: "Report a fraudulent provider", email: CONTACT.supportEmail },
  { key: "copyright", label: "Copyright complaint", email: CONTACT.copyrightEmail },
  { key: "deletion", label: "Account deletion request", email: CONTACT.privacyEmail },
] as const;
type CategoryKey = (typeof CATEGORIES)[number]["key"];

const CATEGORY_HINTS: Partial<Record<CategoryKey, string>> = {
  privacy:
    "Tell us what you'd like: a copy of your data, a correction, deletion, or to object to how we use it. You can also download your data yourself in Settings.",
  abuse:
    "If someone is in immediate danger, contact campus security or emergency services first. You can also report a user directly from their chat or from Manage Friends.",
  fraud: "Include the listing name and what happened. You can also tap \"Report this listing\" on the listing.",
  copyright:
    "Include your contact details, the work you own, where it appears in CampusNav, and a statement that you're the owner or authorised to act for them.",
  deletion:
    "You can delete your account yourself in Settings → Delete Account. Use this form if you can't access the app.",
};

const FAQS = [
  {
    q: "How do I get directions to a building?",
    a: "Open Campus Directory, Cafeterias, or Events from the Account tab, tap any location, and hit \"Get Directions\" — it'll drop a pin and route on the Home map.",
  },
  {
    q: "Why can't I see a location I submitted?",
    a: "Submitted locations go through admin review first. Check Submit a Location on your Account tab — your submission's status (Under Review, Approved, Declined) shows there.",
  },
  {
    q: "How do I share my location with friends?",
    a: "Live location sharing is OFF until you turn it on, from the Friends tab on Home or in Settings. Only friends you've accepted can see you, it stops when you close the app, and you can switch it off at any time.",
  },
  {
    q: "How do I report or block someone?",
    a: "In a chat, tap \"Report / Block\" at the top, or long-press a message and choose \"Report message\". You can also report or block people from Settings → Manage Friends. Listings, Lost & Found posts and events each have a Report option.",
  },
  {
    q: "How do I delete my account or get a copy of my data?",
    a: "Go to Settings. \"Download My Data\" gives you a copy of your personal data, and \"Delete Account\" permanently deletes your account.",
  },
  {
    q: "I found/lost an item on campus — what do I do?",
    a: "Use Lost & Found on your Account tab to report a lost item or search items others have found.",
  },
  {
    q: "How do I update my profile details?",
    a: "Go to Account, tap \"Edit\" at the top of your profile, update your details, then tap \"Save\".",
  },
];

export default function HelpSupportScreen() {
  const router = useRouter();
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const [category, setCategory] = useState<CategoryKey>("general");
  const cat = CATEGORIES.find((c) => c.key === category)!;

  function openEmail() {
    Linking.openURL(
      `mailto:${cat.email}?subject=${encodeURIComponent(`CampusNav: ${cat.label}`)}`,
    );
  }

  function openWhatsApp() {
    Linking.openURL(`https://wa.me/${SUPPORT_WHATSAPP}`);
  }

  async function handleSendFeedback() {
    setError("");
    if (!message.trim()) {
      setError("Please write a message first.");
      return;
    }
    const user = auth.currentUser;
    if (!user) {
      setError(`Please sign in to send a message, or email us at ${cat.email}.`);
      return;
    }
    setSending(true);
    try {
      const newRef = push(ref(database, "supportMessages"));
      await set(newRef, {
        category,
        message: message.trim().slice(0, 4000),
        userId: user?.uid ?? null,
        userEmail: user?.email ?? null,
        submittedAt: Date.now(),
        status: "open",
      });
      setMessage("");
      setSent(true);
      setTimeout(() => setSent(false), 4000);
    } catch (e: any) {
      setError(e.message || "Couldn't send your message. Try again.");
    }
    setSending(false);
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft size={20} color="#fff" strokeWidth={2.4} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Help & Support</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Quick contact */}
        <View style={styles.contactRow}>
          <TouchableOpacity style={styles.contactBtn} onPress={openEmail} activeOpacity={0.8}>
            <Mail size={20} color="#fff" strokeWidth={2.2} />
            <Text style={styles.contactBtnText}>Email Us</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.contactBtn, styles.contactBtnWhatsapp]} onPress={openWhatsApp} activeOpacity={0.8}>
            <MessageCircle size={20} color="#fff" strokeWidth={2.2} />
            <Text style={styles.contactBtnText}>WhatsApp Us</Text>
          </TouchableOpacity>
        </View>

        {/* FAQ */}
        <Text style={styles.sectionTitle}>FREQUENTLY ASKED</Text>
        <View style={styles.faqList}>
          {FAQS.map((item, i) => {
            const open = openIdx === i;
            return (
              <TouchableOpacity
                key={item.q}
                style={styles.faqCard}
                activeOpacity={0.8}
                onPress={() => setOpenIdx(open ? null : i)}
              >
                <View style={styles.faqQRow}>
                  <Text style={styles.faqQ}>{item.q}</Text>
                  {open ? (
                    <ChevronUp size={14} color="#999" strokeWidth={2.4} />
                  ) : (
                    <ChevronDown size={14} color="#999" strokeWidth={2.4} />
                  )}
                </View>
                {open && <Text style={styles.faqA}>{item.a}</Text>}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Feedback form */}
        <Text style={styles.sectionTitle}>SEND US A MESSAGE</Text>
        <View style={styles.feedbackCard}>
          <Text style={styles.catLabel}>What is this about?</Text>
          <View style={styles.catWrap}>
            {CATEGORIES.map((c) => (
              <TouchableOpacity
                key={c.key}
                style={[styles.catChip, category === c.key && styles.catChipOn]}
                onPress={() => setCategory(c.key)}
              >
                <Text style={[styles.catChipText, category === c.key && { color: "#fff" }]}>{c.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {CATEGORY_HINTS[category] ? <Text style={styles.catHint}>{CATEGORY_HINTS[category]}</Text> : null}
          {sent && (
            <View style={[styles.successBox, styles.msgBoxRow]}>
              <CheckCircle2 size={15} color="#1a5c38" strokeWidth={2.2} />
              <Text style={styles.successText}>Message sent — we'll get back to you.</Text>
            </View>
          )}
          {error ? (
            <View style={[styles.errorBox, styles.msgBoxRow]}>
              <AlertTriangle size={15} color="#cc0000" strokeWidth={2.2} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
          <TextInput
            style={styles.feedbackInput}
            placeholder="Describe your issue, bug, or suggestion…"
            placeholderTextColor="#aaa"
            value={message}
            onChangeText={(t) => { setMessage(t); setError(""); }}
            multiline
            numberOfLines={5}
          />
          <TouchableOpacity style={styles.sendBtn} onPress={handleSendFeedback} disabled={sending}>
            {sending ? <ActivityIndicator color="#fff" /> : <Text style={styles.sendBtnText}>Send Message</Text>}
          </TouchableOpacity>
        </View>

        {/* Policies */}
        <Text style={[styles.sectionTitle, { marginTop: 24 }]}>POLICIES</Text>
        <View style={styles.policyRow}>
          {[
            ["Privacy Policy", "/legal/privacy"],
            ["Terms", "/legal/terms"],
            ["Community Guidelines", "/legal/community"],
            ["Copyright", "/legal/copyright"],
            ["All policies", "/legal"],
          ].map(([label, to]) => (
            <TouchableOpacity key={to} style={styles.policyChip} onPress={() => router.push(to as any)}>
              <Text style={styles.policyChipText}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={styles.contactLine}>
          Support: {CONTACT.supportEmail}{"\n"}Privacy: {CONTACT.privacyEmail}
        </Text>
        <Text style={styles.contactLine}>{UNILAG_DISCLAIMER_SHORT}</Text>

        <View style={{ height: 32 }} />
      </ScrollView>
    </KeyboardAvoidingView>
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

  content: { padding: 16 },

  contactRow: { flexDirection: "row", gap: 10, marginBottom: 24 },
  contactBtn: {
    flex: 1,
    backgroundColor: "#1a5c38",
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: "center",
    gap: 6,
  },
  contactBtnWhatsapp: { backgroundColor: "#25D366" },
  contactBtnText: { color: "#fff", fontSize: 13, fontWeight: "700" },

  sectionTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: "#999",
    letterSpacing: 1,
    marginBottom: 10,
  },

  faqList: { marginBottom: 24 },
  faqCard: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#f0f0f0",
  },
  faqQRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  faqQ: { flex: 1, fontSize: 14, fontWeight: "600", color: "#222", marginRight: 10 },
  faqA: { fontSize: 13, color: "#666", lineHeight: 19, marginTop: 10 },

  feedbackCard: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "#f0f0f0",
  },
  msgBoxRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  successBox: { backgroundColor: "#f0fff4", borderWidth: 1, borderColor: "#99eebb", borderRadius: 8, padding: 12, marginBottom: 14 },
  successText: { color: "#1a5c38", fontSize: 13, flex: 1 },
  errorBox: { backgroundColor: "#fff0f0", borderWidth: 1, borderColor: "#ffcccc", borderRadius: 8, padding: 12, marginBottom: 14 },
  errorText: { color: "#cc0000", fontSize: 13, flex: 1 },
  feedbackInput: {
    borderWidth: 1.5,
    borderColor: "#e0e0e0",
    borderRadius: 10,
    padding: 13,
    fontSize: 14,
    color: "#333",
    minHeight: 110,
    textAlignVertical: "top",
    marginBottom: 14,
  },
  sendBtn: { backgroundColor: "#1a5c38", borderRadius: 10, padding: 14, alignItems: "center" },
  sendBtnText: { color: "#fff", fontSize: 15, fontWeight: "700" },

  catLabel: { fontSize: 12, fontWeight: "700", color: "#555", marginBottom: 8 },
  catWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 10 },
  catChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: "#EAF6EE" },
  catChipOn: { backgroundColor: "#1a5c38" },
  catChipText: { fontSize: 12, fontWeight: "600", color: "#1a5c38" },
  catHint: { fontSize: 12, color: "#666", lineHeight: 17, marginBottom: 12, backgroundColor: "#f7faf8", padding: 10, borderRadius: 8 },
  policyRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  policyChip: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#dde7e0", borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7 },
  policyChipText: { fontSize: 12.5, color: "#1a5c38", fontWeight: "700" },
  contactLine: { fontSize: 12, color: "#888", textAlign: "center", marginTop: 14, lineHeight: 18 },
});