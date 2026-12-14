// lib/autoUpdate.ts — makes the website / home-screen app always open fresh.
//
// Home-screen web apps (iPhone and Android) resume the copy they already have
// in memory, so new deploys and fresh data don't show. This file:
//  • when the app is opened again after being away for a while, shows a
//    splash (logo + spinner) and reloads everything from the server;
//  • when the user was only away briefly, reloads only if a new version
//    has been published (so a quick switch to WhatsApp doesn't reset them);
//  • while the app stays open, checks every 10 minutes and applies a new
//    version the next time the user comes back to it.
import { Platform } from "react-native";

const SCRIPT_RE = /\/_expo\/static\/js\/web\/[^"'\s>]+\.js/;
const AWAY_RELOAD_MS = 2 * 60 * 1000; // away this long → always reload on return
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

let splashEl: HTMLDivElement | null = null;
function showSplash() {
  if (splashEl) return;
  if (!document.getElementById("cn-splash-style")) {
    const st = document.createElement("style");
    st.id = "cn-splash-style";
    st.textContent = "@keyframes cnspin{to{transform:rotate(360deg)}}";
    document.head.appendChild(st);
  }
  const el = document.createElement("div");
  el.style.cssText =
    "position:fixed;inset:0;z-index:2147483647;background:#ffffff;display:flex;" +
    "flex-direction:column;align-items:center;justify-content:center;gap:22px;";
  el.innerHTML =
    '<img src="/icon-192.png" alt="" style="width:96px;height:96px;border-radius:24px;' +
    'box-shadow:0 10px 30px rgba(26,92,56,.18)">' +
    '<div style="width:34px;height:34px;border-radius:50%;border:4px solid #dcebe1;' +
    'border-top-color:#1a5c38;animation:cnspin .8s linear infinite"></div>';
  document.body.appendChild(el);
  splashEl = el;
}

function reloadWithSplash() {
  showSplash();
  // Give the splash a moment to paint, then load everything fresh.
  setTimeout(() => window.location.reload(), 60);
}

if (Platform.OS === "web" && typeof window !== "undefined" && typeof document !== "undefined") {
  const running = currentScript();
  let newVersionReady = false;
  let hiddenAt = 0;

  const hasNewVersion = async () => {
    if (!running) return false;
    const latest = await latestScript();
    return !!latest && latest !== running;
  };

  const onReturn = async () => {
    const awayMs = hiddenAt ? Date.now() - hiddenAt : 0;
    hiddenAt = 0;
    if (newVersionReady || awayMs >= AWAY_RELOAD_MS) {
      reloadWithSplash();
      return;
    }
    if (await hasNewVersion()) reloadWithSplash();
  };

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") hiddenAt = Date.now();
    else onReturn();
  });
  // iPhone sometimes restores the page from memory without a visibility event.
  window.addEventListener("pageshow", (e: any) => {
    if (e.persisted) reloadWithSplash();
  });

  setInterval(async () => {
    if (await hasNewVersion()) newVersionReady = true;
  }, CHECK_EVERY_MS);
}

export {};