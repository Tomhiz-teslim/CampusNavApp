// components/InstallPrompt.tsx
// Website only: a small card suggesting "Add CampusNav to your home screen".
//  • Android / Chrome: an "Install" button that opens the browser's own install prompt.
//  • iPhone / iPad (Safari): short instructions (Share → Add to Home Screen),
//    because Apple doesn't let websites show an install button.
// Never shown inside the Android app, when already opened from the home
// screen, or for 14 days after the user taps "Not now".
import { useEffect, useState } from "react";
import { Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Download, Share, X } from "lucide-react-native";

const KEY = "cn_install_prompt_dismissed_at";
const SNOOZE_MS = 24 * 60 * 60 * 1000; // show again the next day
const SHOW_AFTER_MS = 8000; // let the map and any permission prompts settle first

function isStandalone(): boolean {
  try {
    return (
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true
    );
  } catch {
    return false;
  }
}

function isIOS(): boolean {
  const ua = window.navigator.userAgent || "";
  const iPadOS = ua.includes("Macintosh") && "ontouchend" in document;
  return /iphone|ipad|ipod/i.test(ua) || iPadOS;
}

function snoozed(): boolean {
  try {
    const at = Number(window.localStorage.getItem(KEY) || 0);
    return at > 0 && Date.now() - at < SNOOZE_MS;
  } catch {
    return false;
  }
}

function remember(value: number) {
  try {
    window.localStorage.setItem(KEY, String(value));
  } catch {}
}

export default function InstallPrompt() {
  const [mode, setMode] = useState<"android" | "ios" | null>(null);
  const [deferred, setDeferred] = useState<any>(null);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    if (isStandalone() || snoozed()) return;

    let timer: any = null;
    const onBeforeInstall = (e: any) => {
      e.preventDefault(); // we show our own card instead of Chrome's mini-bar
      setDeferred(e);
      timer = setTimeout(() => setMode("android"), SHOW_AFTER_MS);
    };
    const onInstalled = () => {
      remember(Number.MAX_SAFE_INTEGER); // installed: never show again
      setMode(null);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    if (isIOS()) timer = setTimeout(() => setMode("ios"), SHOW_AFTER_MS);

    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!mode) return null;

  const dismiss = () => {
    // iPhone: Safari can't tell if CampusNav is already on the home screen,
    // so once they've seen the instructions we never show them again.
    // Android: hide for 14 days (Chrome itself knows when it's installed).
    remember(Date.now());
    setMode(null);
  };

  const install = async () => {
    if (!deferred) return dismiss();
    try {
      deferred.prompt();
      const choice = await deferred.userChoice;
      if (choice?.outcome === "accepted") remember(Number.MAX_SAFE_INTEGER);
      else remember(Date.now());
    } catch {
      remember(Date.now());
    }
    setDeferred(null);
    setMode(null);
  };

  return (
    <View style={s.wrap} pointerEvents="box-none">
      <View style={s.card}>
        <View style={s.icon}>
          {mode === "android" ? (
            <Download size={20} color="#fff" strokeWidth={2.4} />
          ) : (
            <Share size={20} color="#fff" strokeWidth={2.4} />
          )}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>Add CampusNav to your home screen</Text>
          {mode === "android" ? (
            <Text style={s.sub}>Opens like an app — one tap, full screen.</Text>
          ) : (
            <Text style={s.sub}>
              Tap <Text style={s.bold}>Share</Text> (□↑) at the bottom of Safari, then{" "}
              <Text style={s.bold}>Add to Home Screen</Text>.
            </Text>
          )}
          <View style={s.row}>
            {mode === "android" ? (
              <TouchableOpacity style={s.primary} onPress={install} activeOpacity={0.85}>
                <Text style={s.primaryText}>Install</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity style={s.secondary} onPress={dismiss} activeOpacity={0.85}>
              <Text style={s.secondaryText}>{mode === "android" ? "Not now" : "Got it"}</Text>
            </TouchableOpacity>
          </View>
        </View>
        <TouchableOpacity onPress={dismiss} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <X size={18} color="#64748B" strokeWidth={2.4} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { position: "absolute", left: 12, right: 12, top: 12, zIndex: 9999 },
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    backgroundColor: "#fff",
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: "#dcebe1",
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#1a5c38",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 14.5, fontWeight: "800", color: "#0f2e1d" },
  sub: { fontSize: 12.5, color: "#4a6b58", marginTop: 3, lineHeight: 18 },
  bold: { fontWeight: "800", color: "#1a5c38" },
  row: { flexDirection: "row", gap: 8, marginTop: 10 },
  primary: { backgroundColor: "#1a5c38", borderRadius: 10, paddingHorizontal: 16, paddingVertical: 8 },
  primaryText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  secondary: { backgroundColor: "#f0faf4", borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  secondaryText: { color: "#1a5c38", fontWeight: "700", fontSize: 13 },
});