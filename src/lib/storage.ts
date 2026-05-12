import {
  createDefaultRankingModel,
  trainRankingModel,
} from "./rankingModel";
import { getFirestoreDb } from "./firebase";
import { doc, getDoc, setDoc } from "firebase/firestore";
import type {
  AnswerValue,
  AskedQuestionRecord,
  LearnedQuestionWeight,
  RankingModelState,
} from "../types";

const WEIGHTS_KEY = "ipl-akinator-question-weights-v1";
const SESSIONS_KEY = "ipl-akinator-learning-sessions-v1";
const RANKING_MODEL_KEY = "ipl-akinator-ranking-model-v1";
const FIRESTORE_STATE_COLLECTION = "iplMindReaderState";
const FIRESTORE_WEIGHTS_DOC = "questionWeights";
const FIRESTORE_RANKING_MODEL_DOC = "rankingModel";

type StoredWeights = Record<string, LearnedQuestionWeight>;

type LearningSession = {
  askedQuestions: AskedQuestionRecord[];
  answers: AnswerValue[];
  guessedPlayer: string;
  correctPlayer: string | null;
  createdAt: string;
};

const isBrowser = typeof window !== "undefined";

export function loadQuestionWeights(): StoredWeights {
  if (!isBrowser) {
    return {};
  }

  try {
    const raw = window.localStorage.getItem(WEIGHTS_KEY);
    return raw ? (JSON.parse(raw) as StoredWeights) : {};
  } catch {
    return {};
  }
}

function saveQuestionWeights(weights: StoredWeights) {
  if (!isBrowser) {
    return;
  }
  window.localStorage.setItem(WEIGHTS_KEY, JSON.stringify(weights));
}

export function loadRankingModel(): RankingModelState {
  if (!isBrowser) {
    return createDefaultRankingModel();
  }

  try {
    const raw = window.localStorage.getItem(RANKING_MODEL_KEY);
    if (!raw) {
      return createDefaultRankingModel();
    }

    const stored = JSON.parse(raw) as Partial<RankingModelState>;
    const defaults = createDefaultRankingModel();
    return {
      version: typeof stored.version === "number" ? stored.version : defaults.version,
      weights: {
        ...defaults.weights,
        ...(stored.weights ?? {}),
      },
    };
  } catch {
    return createDefaultRankingModel();
  }
}

function saveRankingModel(model: RankingModelState) {
  if (!isBrowser) {
    return;
  }

  window.localStorage.setItem(RANKING_MODEL_KEY, JSON.stringify(model));
}

async function saveQuestionWeightsToFirestore(weights: StoredWeights) {
  const db = getFirestoreDb();
  if (!db) {
    return;
  }

  await setDoc(doc(db, FIRESTORE_STATE_COLLECTION, FIRESTORE_WEIGHTS_DOC), weights, {
    merge: true,
  });
}

async function saveRankingModelToFirestore(model: RankingModelState) {
  const db = getFirestoreDb();
  if (!db) {
    return;
  }

  await setDoc(doc(db, FIRESTORE_STATE_COLLECTION, FIRESTORE_RANKING_MODEL_DOC), model, {
    merge: true,
  });
}

export async function loadQuestionWeightsFromFirestore(): Promise<StoredWeights> {
  const db = getFirestoreDb();
  if (!db) {
    return {};
  }

  const snapshot = await getDoc(doc(db, FIRESTORE_STATE_COLLECTION, FIRESTORE_WEIGHTS_DOC));
  if (!snapshot.exists()) {
    return {};
  }

  return (snapshot.data() as StoredWeights) ?? {};
}

export async function loadRankingModelFromFirestore(): Promise<RankingModelState> {
  const db = getFirestoreDb();
  if (!db) {
    return createDefaultRankingModel();
  }

  const snapshot = await getDoc(doc(db, FIRESTORE_STATE_COLLECTION, FIRESTORE_RANKING_MODEL_DOC));
  if (!snapshot.exists()) {
    return createDefaultRankingModel();
  }

  const stored = snapshot.data() as Partial<RankingModelState>;
  const defaults = createDefaultRankingModel();
  return {
    version: typeof stored.version === "number" ? stored.version : defaults.version,
    weights: {
      ...defaults.weights,
      ...(stored.weights ?? {}),
    },
  };
}

export function getQuestionEffectiveness(
  weights: StoredWeights,
  questionId: string,
): number {
  const weight = weights[questionId];
  if (!weight) {
    return 1;
  }

  const ratio = (weight.wins + 2) / (weight.losses + 2);
  return Math.min(1.35, Math.max(0.7, ratio));
}

export async function recordQuestionOutcome(
  askedQuestions: AskedQuestionRecord[],
  guessedPlayer: string,
  correctPlayer: string | null,
  answers: AnswerValue[],
  success: boolean,
) {
  const weights = loadQuestionWeights();

  for (const { id: questionId } of askedQuestions) {
    const current = weights[questionId] ?? { wins: 0, losses: 0 };
    if (success) {
      current.wins += 1;
    } else {
      current.losses += 1;
    }
    weights[questionId] = current;
  }

  saveQuestionWeights(weights);
  const rankingModel = loadRankingModel();
  const nextModel = trainRankingModel(rankingModel, askedQuestions, success);
  saveRankingModel(nextModel);

  storeLearningSession({
    askedQuestions,
    answers,
    guessedPlayer,
    correctPlayer,
    createdAt: new Date().toISOString(),
  });

  try {
    await Promise.all([
      saveQuestionWeightsToFirestore(weights),
      saveRankingModelToFirestore(nextModel),
    ]);
  } catch (error) {
    console.warn("Failed to save learning state to Firestore:", error);
  }
}

function storeLearningSession(session: LearningSession) {
  if (!isBrowser) {
    return;
  }

  try {
    const raw = window.localStorage.getItem(SESSIONS_KEY);
    const existing = raw ? (JSON.parse(raw) as LearningSession[]) : [];
    const next = [session, ...existing].slice(0, 40);
    window.localStorage.setItem(SESSIONS_KEY, JSON.stringify(next));
  } catch {
    // Ignore local storage failures.
  }
}
