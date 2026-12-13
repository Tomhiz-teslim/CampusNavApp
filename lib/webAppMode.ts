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
  // Android (Chrome) and other browsers: installable app with its own icon.
  ensure("link", "rel", { rel: "manifest", href: "/manifest.json" });
  ensure("meta", "name", { name: "theme-color", content: "#1a5c38" });
  ensure("meta", "name", { name: "mobile-web-app-capable", content: "yes" });
  // iPhone (Safari): open from the home screen without the browser bars.
  ensure("meta", "name", { name: "apple-mobile-web-app-capable", content: "yes" });
  ensure("meta", "name", { name: "apple-mobile-web-app-title", content: "CampusNav" });
  ensure("meta", "name", { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" });
  ensure("link", "rel", { rel: "apple-touch-icon", href: "/apple-touch-icon.png" });
  // search engines & link previews (whatsapp, x, etc.)
  const desc =
    "campusnav helps unilag students find their way around campus: live walking directions, events, food spots, shuttle routes, campus services and friends' locations.";
  ensure("meta", "name", { name: "description", content: desc });
  ensure("meta", "property", { property: "og:title", content: "campusnav – find your way around unilag" });
  ensure("meta", "property", { property: "og:description", content: desc });
  ensure("meta", "property", { property: "og:image", content: "https://campusnav.com.ng/icon-512.png" });
  ensure("meta", "property", { property: "og:url", content: "https://campusnav.com.ng/" });
}

export {};