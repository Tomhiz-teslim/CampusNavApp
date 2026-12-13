import AsyncStorage from "@react-native-async-storage/async-storage";
import { initializeApp } from "firebase/app";
import * as FirebaseAuth from "firebase/auth";
import { getDatabase } from "firebase/database";
import { Platform } from "react-native";

// On campusnav.com.ng the Google sign-in pop-up runs on our own domain
// (vercel.json forwards /__/auth/* to Firebase), so Google shows
// "continue to campusnav.com.ng" instead of the Firebase address.
const ON_OWN_DOMAIN =
  Platform.OS === "web" &&
  typeof window !== "undefined" &&
  /(^|\.)campusnav\.com\.ng$/.test(window.location.hostname);

const firebaseConfig = {
  apiKey: "AIzaSyB82jsirVDKLI6tYMTobhMDgN2Mq88nUA4",
  authDomain: ON_OWN_DOMAIN ? "campusnav.com.ng" : "campusnavapp-e8c4b.firebaseapp.com",
  databaseURL: "https://campusnavapp-e8c4b-default-rtdb.firebaseio.com",
  projectId: "campusnavapp-e8c4b",
  storageBucket: "campusnavapp-e8c4b.firebasestorage.app",
  messagingSenderId: "774788717790",
  appId: "1:774788717790:web:fc4ee7f4621282aaebb64f",
};

const app = initializeApp(firebaseConfig);

// Web uses the browser's own storage; native keeps AsyncStorage persistence.
export const auth = FirebaseAuth.initializeAuth(app, {
  persistence:
    Platform.OS === "web"
      ? [
          FirebaseAuth.indexedDBLocalPersistence,
          FirebaseAuth.browserLocalPersistence,
        ]
      : (FirebaseAuth as any).getReactNativePersistence(AsyncStorage),
  ...(Platform.OS === "web"
    ? { popupRedirectResolver: FirebaseAuth.browserPopupRedirectResolver }
    : {}),
});

export const database = getDatabase(app);