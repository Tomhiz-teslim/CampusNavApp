// lib/autoUpdate.ts — keeps the website / home-screen app on the latest version.
//
// Home-screen web apps (iPhone and Android) resume the copy they already have,
// so a new deploy can go unnoticed for days. Each web build loads one main
// script whose file name changes with every deploy. When the app comes back
// to the foreground (and every 10 minutes while it's open), we fetch the
// page again and compare that file name. If it changed, a new version is
// live, so we reload — at a moment the user is just returning to the app.
import { Platform } from "react-native";

const SCRIPT_RE = /\/_expo\/static\/js\/web\/[^"'\s>]+\.js/;
const CHECK_EVERY_MS = 10 * 60 * 1000;

function currentScript(): string | null {
  const el = Array.from(document.scripts).find((s) => SCRIPT_RE.test(s.src));
  const m = el?.src.match(SCRIPT_RE);
  return m ? m[0] : null;
}

async function latestScript(): Promise<string | null> {
  try {
    const res = await fetch(`/?v=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return null;
    const m = (await res.text()).match(SCRIPT_RE);
    return m ? m[0] : null;
  } catch {
    return null; // offline: try again later
  }
}

if (Platform.OS === "web" && typeof window !== "undefined" && typeof document !== "undefined") {
  const running = currentScript();
  let newVersionReady = false;
  let checking = false;

  const check = async (reloadNow: boolean) => {
    if (!running || checking) return;
    checking = true;
    const latest = await latestScript();
    checking = false;
    if (latest && latest !== running) {
      newVersionReady = true;
      if (reloadNow) window.location.reload();
    }
  };

  // Coming back to the app: reload straight away if a new version is live.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (newVersionReady) window.location.reload();
    else check(true);
  });
  window.addEventListener("pageshow", (e: any) => {
    if (e.persisted) check(true);
  });

  // While the app stays open: just note it, and reload on the next return,
  // so nobody loses what they're typing.
  setInterval(() => check(false), CHECK_EVERY_MS);
}

export {};