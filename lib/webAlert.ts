import { Alert, Platform } from "react-native";

if (Platform.OS === "web" && !(Alert as any).__patched) {
  Alert.alert = (title: string, message?: string, buttons?: any[]) => {
    const text = [title, message].filter(Boolean).join("\n\n");

    if (!buttons || buttons.length <= 1) {
      window.alert(text);
      buttons?.[0]?.onPress?.();
      return;
    }

    const cancel = buttons.find((b) => b.style === "cancel");
    const action = buttons.find((b) => b !== cancel);

    if (window.confirm(text)) action?.onPress?.();
    else cancel?.onPress?.();
  };
  (Alert as any).__patched = true;
}

export {};