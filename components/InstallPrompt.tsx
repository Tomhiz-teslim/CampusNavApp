// components/InstallPrompt.tsx
// Website only: a centred pop-up suggesting "Add CampusNav to your home screen".
//  • Android / Chrome: an "Install" button that opens the browser's own install prompt.
//  • iPhone / iPad (Safari): short instructions (Share → Add to Home Screen),
//    because Apple doesn't let websites show an install button.
// Never shown inside the Android app, when already opened from the home
// screen, or again the same day after the user closes it.
import { useEffect, useState } from "react";
import { Image, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Download, PlusSquare, Share, X } from "lucide-react-native";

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

  const isAndroid = mode === "android";

  return (
    <View style={s.overlay}>
      <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={dismiss} />
      <View style={s.card}>
        <TouchableOpacity
          style={s.close}
          onPress={dismiss}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <X size={18} color="#64748B" strokeWidth={2.4} />
        </TouchableOpacity>

        <View style={s.appIconRing}>
          <Image source={{ uri: "/icon-192.png" }} style={s.appIcon} />
        </View>
        <Text style={s.title}>Get the CampusNav app</Text>
        <Text style={s.sub}>
          Add it to your home screen: it opens full screen like an app, in one tap.
        </Text>

        {isAndroid ? (
          <TouchableOpacity style={s.primary} onPress={install} activeOpacity={0.85}>
            <Download size={18} color="#fff" strokeWidth={2.4} />
            <Text style={s.primaryText}>Install CampusNav</Text>
          </TouchableOpacity>
        ) : (
          <View style={s.steps}>
            <View style={s.step}>
              <View style={s.stepNum}><Text style={s.stepNumText}>1</Text></View>
              <Text style={s.stepText}>
                Tap <Text style={s.bold}>Share</Text> (or <Text style={s.bold}>•••</Text> then Share)
              </Text>
              <View style={s.stepIcon}><Share size={16} color="#1a5c38" strokeWidth={2.4} /></View>
            </View>
            <View style={s.step}>
              <View style={s.stepNum}><Text style={s.stepNumText}>2</Text></View>
              <Text style={s.stepText}>
                Choose <Text style={s.bold}>Add to Home Screen</Text>
              </Text>
              <View style={s.stepIcon}><PlusSquare size={16} color="#1a5c38" strokeWidth={2.4} /></View>
            </View>
            <View style={s.step}>
              <View style={s.stepNum}><Text style={s.stepNumText}>3</Text></View>
              <Text style={s.stepText}>
                Tap <Text style={s.bold}>Add</Text>
              </Text>
            </View>
          </View>
        )}

        <TouchableOpacity style={s.secondary} onPress={dismiss} activeOpacity={0.85}>
          <Text style={s.secondaryText}>{isAndroid ? "Not now" : "Got it"}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 9999,
    backgroundColor: "rgba(6, 24, 14, 0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: "#fff",
    borderRadius: 26,
    paddingTop: 30,
    paddingBottom: 18,
    paddingHorizontal: 22,
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  close: {
    position: "absolute",
    top: 14,
    right: 14,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#F1F5F2",
    alignItems: "center",
    justifyContent: "center",
  },
  appIconRing: {
    width: 84,
    height: 84,
    borderRadius: 22,
    backgroundColor: "#EAF6EE",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  appIcon: { width: 68, height: 68, borderRadius: 16 },
  title: { fontSize: 20, fontWeight: "800", color: "#0f2e1d", textAlign: "center" },
  sub: {
    fontSize: 14,
    color: "#4a6b58",
    marginTop: 6,
    lineHeight: 20,
    textAlign: "center",
    marginBottom: 18,
  },
  steps: { alignSelf: "stretch", gap: 10, marginBottom: 6 },
  step: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#F5F7F5",
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 12,
  },
  stepNum: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#1a5c38",
    alignItems: "center",
    justifyContent: "center",
  },
  stepNumText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  stepText: { flex: 1, fontSize: 14.5, color: "#1f2937" },
  stepIcon: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#dcebe1",
    alignItems: "center",
    justifyContent: "center",
  },
  bold: { fontWeight: "800", color: "#1a5c38" },
  primary: {
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#1a5c38",
    borderRadius: 14,
    paddingVertical: 14,
  },
  primaryText: { color: "#fff", fontWeight: "800", fontSize: 15.5 },
  secondary: { marginTop: 10, paddingVertical: 10, paddingHorizontal: 20 },
  secondaryText: { color: "#64748B", fontWeight: "700", fontSize: 14 },
});