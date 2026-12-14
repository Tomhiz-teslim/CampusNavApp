import Constants from "expo-constants";
import { get, ref, remove, set, update } from "firebase/database";
import { Platform } from "react-native";
import { database } from "./firebase";
import { disableWebPush, enableWebPush, sendWebPush } from "./webPush";

// Remote push doesn't work in Expo Go, so everything below is skipped there
const isExpoGo = Constants.appOwnership === "expo";

let openChatUid: string | null = null;
export function setOpenChatUid(uid: string | null) {
  openChatUid = uid;
}

/** Respects Settings → Notifications (default ON). */
async function pushAllowed(uid: string) {
  try {
    const v = (await get(ref(database, `users/${uid}/settings/notificationsEnabled`))).val();
    return v !== false;
  } catch {
    return true;
  }
}

/**
 * Called by the Settings switch. Turning notifications OFF deletes this
 * account's push tokens, so nobody (friends, admins) can send it pushes;
 * turning them ON registers the device again.
 */
export async function setPushEnabled(uid: string, enabled: boolean) {
  // Website / home-screen app: ask now, while we're still inside the tap.
  if (Platform.OS === "web") {
    if (enabled) enableWebPush().catch(() => {});
    else disableWebPush().catch(() => {});
  }
  await update(ref(database, `users/${uid}/settings`), { notificationsEnabled: enabled });
  if (!enabled) {
    await remove(ref(database, `pushTokens/${uid}`)).catch(() => {});
    await update(ref(database, `users/${uid}`), { expoPushToken: null }).catch(() => {});
  } else if (!isExpoGo) {
    await registerForPush(uid);
  }
}

async function registerForPush(uid: string) {
  try {
    if (!(await pushAllowed(uid))) return;
    const Notifications = require("expo-notifications");
    const Device = require("expo-device");
    if (!Device.isDevice) return;

    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("messages", {
        name: "Messages",
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted")
      status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== "granted") return;

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      (Constants as any).easConfig?.projectId;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    // Stored outside users/{uid} so friends' devices can read the token
    // without being able to read the rest of the private profile.
    await set(ref(database, `pushTokens/${uid}`), token);
  } catch (e) {
    if (__DEV__) console.log("[push] register failed", e);
  }
}

export function initPush(
  uid: string,
  onOpenChat: (fromUid: string, fromName: string) => void,
) {
  if (isExpoGo) return () => {};
  let sub: any;
  try {
    const Notifications = require("expo-notifications");

    // Don't pop a banner if you're already inside that chat
    Notifications.setNotificationHandler({
      handleNotification: async (n: any) => {
        const show = n?.request?.content?.data?.fromUid !== openChatUid;
        return {
          shouldShowAlert: show,
          shouldShowBanner: show,
          shouldShowList: show,
          shouldPlaySound: show,
          shouldSetBadge: false,
        };
      },
    });

    const open = (resp: any) => {
      const d = resp?.notification?.request?.content?.data;
      if (d?.fromUid) onOpenChat(d.fromUid, d.fromName || "Chat");
    };
    sub = Notifications.addNotificationResponseReceivedListener(open);
    Notifications.getLastNotificationResponseAsync?.().then((r: any) => r && open(r));
  } catch {}
  registerForPush(uid);
  return () => sub?.remove?.();
}

export async function sendPush(
  toUid: string,
  title: string,
  body: string,
  data: Record<string, any> = {},
) {
  // Friends using the website / home-screen app.
  sendWebPush(toUid, title, body, data.kind === "friend" ? "friend" : "message");
  try {
    const token = (await get(ref(database, `pushTokens/${toUid}`))).val();
    if (!token) return;
    await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        to: token,
        title,
        body,
        sound: "default",
        channelId: "messages",
        data,
      }),
    });
  } catch {}
}