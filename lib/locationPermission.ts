// lib/locationPermission.ts — ask for location once, then never nag.
//
//  • If the user already allowed location, we use it straight away — no prompt.
//  • The first time they allow it on Android, we also ask the phone to switch
//    its location (GPS) on, so they don't have to open Settings themselves.
//  • After that we remember it's set up. If they later switch location off,
//    that's their choice — the app does not keep asking.
//  • If they said "Don't allow" and the system won't show the prompt again,
//    we don't keep asking either.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { Platform } from "react-native";

const SETUP_DONE_KEY = "cn_location_setup_done";

export async function ensureLocationReady(): Promise<boolean> {
  try {
    const current = await Location.getForegroundPermissionsAsync();
    let granted = current.status === "granted";

    if (!granted && current.canAskAgain !== false) {
      granted = (await Location.requestForegroundPermissionsAsync()).status === "granted";
    }
    if (!granted) return false;

    if (Platform.OS === "android") {
      const setupDone = (await AsyncStorage.getItem(SETUP_DONE_KEY)) === "1";
      const servicesOn = await Location.hasServicesEnabledAsync();
      if (!servicesOn && !setupDone) {
        // Shows Android's one-tap "Turn on location" dialog — only this once.
        try {
          await Location.enableNetworkProviderAsync();
        } catch {
          // They tapped "No thanks": respect it.
        }
      }
      await AsyncStorage.setItem(SETUP_DONE_KEY, "1");
      return await Location.hasServicesEnabledAsync();
    }

    await AsyncStorage.setItem(SETUP_DONE_KEY, "1");
    return true;
  } catch {
    return false;
  }
}