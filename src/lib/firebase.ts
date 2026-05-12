import { getApp, getApps, initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim(),
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim(),
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim(),
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim(),
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim(),
  appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim(),
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID?.trim(),
};

export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.authDomain &&
      firebaseConfig.projectId &&
      firebaseConfig.appId,
  );
}

export function getFirebaseApp() {
  return getApps().length ? getApp() : initializeApp(firebaseConfig);
}

export function getFirestoreDb() {
  if (!isFirebaseConfigured()) {
    return null;
  }

  const app = getFirebaseApp();
  return getFirestore(app);
}

export function getFirebaseAnalytics() {
  if (
    !isFirebaseConfigured() ||
    !import.meta.env.VITE_FIREBASE_MEASUREMENT_ID ||
    typeof window === "undefined"
  ) {
    return null;
  }

  try {
    const app = getFirebaseApp();
    return getAnalytics(app);
  } catch (error) {
    console.warn("Firebase analytics not initialized:", error);
    return null;
  }
}
