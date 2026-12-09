import React, { useEffect } from "react";
import { Platform, View } from "react-native";

export default function WebFrame({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (Platform.OS !== "web") return;

    const style = document.createElement("style");
    style.id = "web-frame-css";
    style.textContent = `
      html, body, #root { height: 100%; margin: 0; padding: 0; background: #e9eee9; }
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
        "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover"
      );
    }
    return () => style.remove();
  }, []);

  if (Platform.OS !== "web") return <>{children}</>;

  return (
    <View style={{ flex: 1, alignItems: "center", backgroundColor: "#e9eee9" }}>
      <View
        style={
          {
            flex: 1,
            width: "100%",
            maxWidth: 430,
            backgroundColor: "#F5F7F5",
            overflow: "hidden",
            transform: "translateZ(0)",
            boxShadow: "0 0 40px rgba(0,0,0,0.15)",
          } as any
        }
      >
        {children}
      </View>
    </View>
  );
}