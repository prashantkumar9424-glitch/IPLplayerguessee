import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import type { CloudGameSession } from "../types";
import { getFirestoreDb } from "./firebase";

const SESSIONS_COLLECTION = "iplMindReaderSessions";

export async function persistGameSessionToFirestore(session: CloudGameSession) {
  const db = getFirestoreDb();
  if (!db) {
    return;
  }

  await addDoc(collection(db, SESSIONS_COLLECTION), {
    ...session,
    createdAt: serverTimestamp(),
  });
}
