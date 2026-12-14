// components/NotifyPrompt.tsx — asks people using the home-screen app to turn on
// message notifications. iPhone only allows asking after a tap, so this card
// provides the tap. Shows once; if they say "Not now", again after 3 days.
import { useEffect, useState } from "react";
import { Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Bell, X } from "lucide-react-native";
import { enableWebPush, isStandalone, notificationPermission } from "../lib/webPush";

const KEY = "cn_notify_prompt_dismissed_at";
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
const SHOW_AFTER_MS = 6000;

export default function NotifyPrompt() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    if (!isStandalone() || notificationPermission() !== "default") return;
    try {
      const at = Number(window.localStorage.getItem(KEY) || 0);
      if (at && Date.now() - at < SNOOZE_MS) return;
    } catch {}
    const t = setTimeout(() => setShow(true), SHOW_AFTER_MS);
    return () => clearTimeout(t);
  }, []);

  if (!show) return null;

  const dismiss = () => {
    try { window.localStorage.setItem(KEY, String(Date.now())); } catch {}
    setShow(false);
  };
  const turnOn = () => {
    enableWebPush().finally(() => setShow(false)); // must run inside the tap
  };

  return (
    <View style={s.overlay}>
      <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={dismiss} />
      <View style={s.card}>
        <TouchableOpacity style={s.close} onPress={dismiss} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <X size={18} color="#64748B" strokeWidth={2.4} />
        </TouchableOpacity>
        <View style={s.ring}>
          <Bell size={38} color="#1a5c38" strokeWidth={2.2} />
        </View>
        <Text style={s.title}>Don't miss a message</Text>
        <Text style={s.sub}>
          Get a notification, and a number on the CampusNav icon, when a friend messages you.
        </Text>
        <TouchableOpacity style={s.primary} onPress={turnOn} activeOpacity={0.85}>
          <Text style={s.primaryText}>Turn on notifications</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.secondary} onPress={dismiss} activeOpacity={0.85}>
          <Text style={s.secondaryText}>Not now</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  overlay: {
    position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 9999,
    backgroundColor: "rgba(6, 24, 14, 0.55)", alignItems: "center", justifyContent: "center", padding: 24,
  },
  card: {
    width: "100%", maxWidth: 360, backgroundColor: "#fff", borderRadius: 26,
    paddingTop: 30, paddingBottom: 18, paddingHorizontal: 22, alignItems: "center",
    shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 12,
  },
  close: {
    position: "absolute", top: 14, right: 14, width: 32, height: 32, borderRadius: 16,
    backgroundColor: "#F1F5F2", alignItems: "center", justifyContent: "center",
  },
  ring: {
    width: 84, height: 84, borderRadius: 42, backgroundColor: "#EAF6EE",
    alignItems: "center", justifyContent: "center", marginBottom: 16,
  },
  title: { fontSize: 20, fontWeight: "800", color: "#0f2e1d", textAlign: "center" },
  sub: { fontSize: 14, color: "#4a6b58", marginTop: 6, lineHeight: 20, textAlign: "center", marginBottom: 18 },
  primary: {
    alignSelf: "stretch", alignItems: "center", justifyContent: "center",
    backgroundColor: "#1a5c38", borderRadius: 14, paddingVertical: 14,
  },
  primaryText: { color: "#fff", fontWeight: "800", fontSize: 15.5 },
  secondary: { marginTop: 10, paddingVertical: 10, paddingHorizontal: 20 },
  secondaryText: { color: "#64748B", fontWeight: "700", fontSize: 14 },
});