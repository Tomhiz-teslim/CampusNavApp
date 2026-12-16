// lib/returningUser.ts — remembers that someone has signed in on this device
// before. Returning people are sent to Log In; brand-new people to Sign Up.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

const KEY = "cn_has_account";
let returning = false;

// Read it straight away (instant on web, a moment later on the phone app).
try {
  if (Platform.OS === "web" && typeof localStorage !== "undefined") {
    returning = localStorage.getItem(KEY) === "1";
  } else {
    AsyncStorage.getItem(KEY)
      .then((v) => {
        if (v === "1") returning = true;
      })
      .catch(() => {});
  }
} catch {}

/** Call when someone is signed in. */
export function markReturningUser() {
  if (returning) return;
  returning = true;
  try {
    if (Platform.OS === "web" && typeof localStorage !== "undefined") {
      localStorage.setItem(KEY, "1");
    } else {
      AsyncStorage.setItem(KEY, "1").catch(() => {});
    }
  } catch {}
}

/** Where to send someone who needs to sign in. */
export function signInRoute(): "/login" | "/register" {
  return returning ? "/login" : "/register";
}

export function isReturningUser() {
  return returning;
}