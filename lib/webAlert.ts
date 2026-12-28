// lib/webAlert.ts — every Alert.alert(...) in the app (web and Android) shows
// as CampusNav's own styled pop-up instead of the browser's or phone's plain
// box. Alerts wait in a queue and show one at a time; <AlertHost /> (in
// app/_layout.tsx) draws them.
import { Alert, Platform } from "react-native";

export type AlertButton = {
  text?: string;
  style?: "default" | "cancel" | "destructive";
  onPress?: () => void;
};
export type QueuedAlert = {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
};

let queue: QueuedAlert[] = [];
let nextId = 0;
const subscribers = new Set<(q: QueuedAlert[]) => void>();

function emit() {
  subscribers.forEach((f) => f(queue));
}

/** Listen to the queue of alerts waiting to be shown. */
export function subscribeAlerts(f: (q: QueuedAlert[]) => void) {
  subscribers.add(f);
  f(queue);
  return () => {
    subscribers.delete(f);
  };
}

/** Close an alert (the next one in the queue then shows). */
export function dismissAlert(id: number) {
  queue = queue.filter((a) => a.id !== id);
  emit();
}

// iPhone apps keep the system alert: iOS can't show a pop-up on top of
// another open pop-up, so a styled one could get lost there.
if (Platform.OS !== "ios" && !(Alert as any).__styled) {
  Alert.alert = (title: string, message?: string, buttons?: AlertButton[]) => {
    queue = [
      ...queue,
      {
        id: ++nextId,
        title: String(title ?? ""),
        message: message ? String(message) : undefined,
        buttons: buttons && buttons.length ? buttons : [{ text: "OK" }],
      },
    ];
    emit();
  };
  (Alert as any).__styled = true;
}