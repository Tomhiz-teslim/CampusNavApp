import React, { useEffect } from "react";
import { Platform, Text, useWindowDimensions, View } from "react-native";
import { router, usePathname } from "expo-router";
import { UNILAG_DISCLAIMER_SHORT } from "../lib/legal";

// Screens that are a full-screen map use the whole browser width. Every other
// screen (forms, settings, lists, policies) is shown in a centred column so
// text and buttons stay a comfortable size on wide monitors.
const FULL_WIDTH_ROUTES = new Set(["/", "/home", "/map", "/map-builder"]);
const CONTENT_MAX_WIDTH = 760;

// Website footer (desktop widths). On phones the same links live in the
// login, register, account, settings, about and help screens.
const FOOTER_LINKS: [string, string][] = [
  ["Privacy Policy", "/legal/privacy"],
  ["Terms", "/legal/terms"],
  ["Community Guidelines", "/legal/community"],
  ["Disclaimer", "/legal/disclaimer"],
  ["Copyright", "/legal/copyright"],
  ["Help & Support", "/help-support"],
];

function WebFooter() {
  return (
    <View
      style={{
        paddingVertical: 8,
        paddingHorizontal: 12,
        alignItems: "center",
        gap: 4,
      }}
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 14 }}>
        {FOOTER_LINKS.map(([label, to]) => (
          <Text
            key={to}
            onPress={() => {
              try {
                router.push(to as any);
              } catch {}
            }}
            style={{ fontSize: 12, color: "#1a5c38", fontWeight: "600", cursor: "pointer" } as any}
          >
            {label}
          </Text>
        ))}
      </View>
      <Text style={{ fontSize: 11, color: "#6b7f73" }}>
        © {new Date().getFullYear()} Even Tech · {UNILAG_DISCLAIMER_SHORT}
      </Text>
    </View>
  );
}

export default function WebFrame({ children }: { children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const pathname = usePathname();
  const fullWidth = FULL_WIDTH_ROUTES.has(pathname || "/");
  const showFooter = Platform.OS === "web" && width >= 700;
  useEffect(() => {
    if (Platform.OS !== "web") return;

    const style = document.createElement("style");
    style.id = "web-frame-css";
    style.textContent = `
      /* The page behind the app is white, like the bottom bar, so even if iOS
         measures the screen a little short there is no grey strip. */
      html, body { height: 100%; margin: 0; padding: 0; background: #ffffff; }
      #root { height: 100%; margin: 0; padding: 0; background: #e9eee9; }
      body { overflow: hidden; overscroll-behavior: none; -webkit-text-size-adjust: 100%; }
      #root { height: 100dvh; }
      *, *:focus, *:focus-visible, *:active {
        outline: none !important;
        outline-color: transparent !important;
        -webkit-tap-highlight-color: transparent !important;
      }
      input, textarea, select,
      input:focus, textarea:focus, select:focus,
      input:focus-visible, textarea:focus-visible, select:focus-visible {
        outline: none !important;
        box-shadow: none !important;
        -webkit-box-shadow: none !important;
      }
    `;
    document.head.appendChild(style);

    const meta = document.querySelector('meta[name="viewport"]');
    if (meta) {
      meta.setAttribute(
        "content",
        "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover, interactive-widget=resizes-content"
      );
    }
    return () => style.remove();
  }, []);

  if (Platform.OS !== "web") return <>{children}</>;

  // A soft edge only when there is grey space beside the column.
  const columned = !fullWidth && width > CONTENT_MAX_WIDTH;

  return (
    <View style={{ flex: 1, alignItems: "center", backgroundColor: "#e9eee9" }}>
      <View
        style={
          {
            flex: 1,
            width: "100%",
            maxWidth: fullWidth ? undefined : CONTENT_MAX_WIDTH,
            backgroundColor: "#F5F7F5",
            overflow: "hidden",
            transform: "translateZ(0)",
            boxShadow: columned ? "0 0 30px rgba(0,0,0,0.10)" : undefined,
          } as any
        }
      >
        {children}
      </View>
      {showFooter ? <WebFooter /> : null}
    </View>
  );
}