// lib/webAppMode.ts — makes the website open full-screen like an app when it
// is added to the home screen (iPhone and Android).
//
// The web build doesn't use app/+html.tsx, so the "app mode" tags are added
// to the page here instead. Safe to import on phones: it does nothing there.
import { Platform } from "react-native";

function ensure(tag: "meta" | "link", key: string, attrs: Record<string, string>) {
  const head = document.head;
  if (!head || head.querySelector(`${tag}[${key}="${attrs[key]}"]`)) return;
  const el = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  head.appendChild(el);
}

if (Platform.OS === "web" && typeof document !== "undefined") {
  // Home-screen app (iPhone): fill the whole screen, so the bottom nav sits
  // at the very bottom…
  const vp = document.querySelector('meta[name="viewport"]');
  if (vp) {
    const c = vp.getAttribute("content") || "width=device-width, initial-scale=1";
    if (!/viewport-fit/.test(c)) vp.setAttribute("content", `${c}, viewport-fit=cover`);
  }
  // …but keep every screen and pop-up BELOW the clock/battery bar. The strip
  // behind the status bar shows CampusNav green (its text is white).
  // Only applies when opened from the home screen; Safari/Chrome tabs are unchanged.
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as any).standalone === true;
  if (standalone) document.documentElement.classList.add("cn-standalone");
  // iPhone home-screen app: after typing (log in / log out) iOS can leave the
  // screen shorter than it really is, so the bottom nav floats up. Keep the
  // app at the full screen height and scroll back into place when the
  // keyboard closes.
  if (standalone && !(window as any).__cnHeightFix) {
    (window as any).__cnHeightFix = true;
    const docEl = document.documentElement;
    let tallest = 0;
    let wide = window.innerWidth;
    const isTyping = () => {
      const a = document.activeElement as any;
      return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable);
    };
    const apply = () => {
      if (window.innerWidth !== wide) {
        wide = window.innerWidth; // turned the phone: measure again
        tallest = 0;
      }
      // iOS 26 home-screen bug: with the see-through status bar, iOS reports
      // the page about 59 px shorter than the screen (the status bar's
      // height), which left an empty strip under the bottom nav. The
      // home-screen app always fills the whole screen, so use the screen's
      // own height instead of what iOS reports.
      const portrait = window.innerHeight >= window.innerWidth;
      const screenH = portrait
        ? Math.max(screen.width, screen.height)
        : Math.min(screen.width, screen.height);
      // iPhone/iPad only: on Android the screen also holds the system bars.
      const ios =
        /iPhone|iPad|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      const h = Math.max(window.innerHeight, docEl.clientHeight || 0, ios ? screenH : 0);
      if (h > tallest) tallest = h; // never shrink for the keyboard
      docEl.style.setProperty("--cn-h", `${tallest}px`);
      // The page now reaches the very bottom, so the bottom nav keeps the
      // space for the iPhone's home bar.
      docEl.style.setProperty("--cn-sab", "env(safe-area-inset-bottom)");
    };
    const settle = () =>
      setTimeout(() => {
        if (isTyping()) return;
        window.scrollTo(0, 0);
        document.body.scrollTop = 0;
        apply();
      }, 250);
    apply();
    window.addEventListener("resize", apply);
    window.visualViewport?.addEventListener("resize", apply);
    document.addEventListener("focusout", settle);
    window.addEventListener("pageshow", settle);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) settle();
    });
    const fix = document.createElement("style");
    fix.id = "cn-height";
    fix.textContent = `
      html.cn-standalone, html.cn-standalone body { height: var(--cn-h, 100vh) !important; overflow: hidden; }
      html.cn-standalone #root { height: var(--cn-h, 100vh) !important; }
    `;
    document.head.appendChild(fix);
  }
  if (!document.getElementById("cn-bg")) {
    const st = document.createElement("style");
    st.id = "cn-bg";
    st.textContent = `
      html, body { background-color: #1a5c38; height: 100%; }
      /* Anything below the app on the home-screen app is white, like the bottom bar. */
      html.cn-standalone { background-color: #ffffff; }
      .cn-standalone body { min-height: 100vh; min-height: -webkit-fill-available; }
      .cn-standalone #root { height: 100vh; height: 100dvh; }
      .cn-standalone #root { padding-top: env(safe-area-inset-top); box-sizing: border-box; }
      .cn-standalone [aria-modal="true"] { padding-top: env(safe-area-inset-top) !important; box-sizing: border-box; }
    `;
    document.head.appendChild(st);
  }

  // Android (Chrome) and other browsers: installable app with its own icon.
  ensure("link", "rel", { rel: "manifest", href: "/manifest.json" });
  ensure("meta", "name", { name: "theme-color", content: "#1a5c38" });
  ensure("meta", "name", { name: "mobile-web-app-capable", content: "yes" });
  // iPhone (Safari): open from the home screen without the browser bars.
  ensure("meta", "name", { name: "apple-mobile-web-app-capable", content: "yes" });
  ensure("meta", "name", { name: "apple-mobile-web-app-title", content: "CampusNav" });
  ensure("meta", "name", { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" });
  ensure("link", "rel", { rel: "apple-touch-icon", href: "/apple-touch-icon.png" });
  // Google only shows favicons that are a multiple of 48 px, so point it
  // at the 192×192 icon as well as the default favicon.ico.
  ensure("link", "sizes", { rel: "icon", type: "image/png", sizes: "192x192", href: "/icon-192.png" });

  // Search engines and link previews (WhatsApp, X, etc.)
  const desc =
    "The all-in-one campus app for Nigerian universities, now at UNILAG and UI: walking directions to any building, nearest food spots, campus events, friends' live location, student services and Lost & Found. Free.";
  ensure("meta", "name", { name: "description", content: desc });
  ensure("meta", "property", { property: "og:site_name", content: "CampusNav" });
  ensure("meta", "property", { property: "og:title", content: "CampusNav – Find your way around campus" });
  ensure("meta", "property", { property: "og:description", content: desc });
  ensure("meta", "property", { property: "og:image", content: "https://campusnav.com.ng/icon-512.png" });
  ensure("meta", "property", { property: "og:url", content: "https://campusnav.com.ng/" });

  // Structured data: tells Google which app this is, who makes it and what
  // it does, so it isn't mixed up with other "Campus Nav" apps.
  if (!document.getElementById("cn-jsonld")) {
    const ld = document.createElement("script");
    ld.id = "cn-jsonld";
    ld.type = "application/ld+json";
    ld.text = JSON.stringify({
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "WebSite",
          name: "CampusNav",
          alternateName: ["CampusNav UNILAG", "Campus Nav UNILAG", "CampusNav UI", "CampusNav Ibadan"],
          url: "https://campusnav.com.ng/",
        },
        {
          "@type": "Organization",
          name: "Even Tech",
          url: "https://campusnav.com.ng/",
          logo: "https://campusnav.com.ng/icon-512.png",
        },
        {
          "@type": "WebApplication",
          name: "CampusNav",
          url: "https://campusnav.com.ng/",
          applicationCategory: "TravelApplication",
          operatingSystem: "Web, Android",
          description: desc,
          featureList: [
            "Built for Nigerian universities: the University of Lagos (UNILAG) and the University of Ibadan (UI)",
            "Walking directions to any faculty, hall, lecture theatre or office on campus",
            "Find the nearest cafeteria and food spots",
            "Campus events with one-tap directions to the venue",
            "See friends' live location on the map (only friends you accept; off by default)",
            "Chat with friends; messages disappear 48 hours after they're seen",
            "Campus services marketplace: printing, laundry, barbing, repairs, tutors and more",
            "Students can list their own business, with WhatsApp, call and directions buttons",
            "Lost & Found for the campus community",
            "Shuttle routes and emergency contacts (UNILAG; more schools coming)",
            "Works in any browser and can be added to the home screen like an app",
          ],
          audience: { "@type": "Audience", audienceType: "Students of the University of Lagos (UNILAG) and the University of Ibadan (UI)" },
          offers: { "@type": "Offer", price: "0", priceCurrency: "NGN" },
          author: { "@type": "Organization", name: "Even Tech" },
        },
      ],
    });
    document.head.appendChild(ld);
  }
}

export {};