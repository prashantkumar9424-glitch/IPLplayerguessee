import { MAX_QUESTIONS } from "../config";
import type {
  QuestionCategory,
  RankingFeatureKey,
  RankingFeatures,
  RankingModelState,
} from "../types";

export const FEATURE_KEYS: RankingFeatureKey[] = [
  "bias",
  "infoGain",
  "balance",
  "effectiveness",
  "questionProgress",
  "remainingEntropy",
  "candidateRatio",
  "categoryCountry",
  "categoryRole",
  "categoryStyle",
  "categoryTeam",
  "categoryAward",
  "categoryEra",
  "categoryStatus",
  "categorySkill",
  "categoryTitle",
];

const LEARNING_RATE = 0.08;

export function createDefaultRankingModel(): RankingModelState {
  return {
    version: 1,
    weights: {
      bias: 0,
      infoGain: 2.8,
      balance: 1.2,
      effectiveness: 0.9,
      questionProgress: -0.15,
      remainingEntropy: 0.75,
      candidateRatio: 0.45,
      categoryCountry: 0.1,
      categoryRole: 0.18,
      categoryStyle: 0.1,
      categoryTeam: 0.2,
      categoryAward: 0.12,
      categoryEra: 0.08,
      categoryStatus: 0.08,
      categorySkill: 0.16,
      categoryTitle: 0.08,
    },
  };
}

export function buildRankingFeatures(input: {
  normalizedInfoGain: number;
  truthRatio: number;
  effectiveness: number;
  questionCount: number;
  remainingEntropy: number;
  candidateRatio: number;
  category: QuestionCategory;
}): RankingFeatures {
  return {
    bias: 1,
    infoGain: clamp(input.normalizedInfoGain),
    balance: clamp(1 - Math.abs(input.truthRatio - 0.5) * 2),
    effectiveness: clamp(input.effectiveness),
    questionProgress: clamp(input.questionCount / MAX_QUESTIONS),
    remainingEntropy: clamp(input.remainingEntropy),
    candidateRatio: clamp(1 - Math.abs(input.candidateRatio - 0.5) * 2),
    categoryCountry: input.category === "country" ? 1 : 0,
    categoryRole: input.category === "role" ? 1 : 0,
    categoryStyle: input.category === "style" ? 1 : 0,
    categoryTeam: input.category === "team" ? 1 : 0,
    categoryAward: input.category === "award" ? 1 : 0,
    categoryEra: input.category === "era" ? 1 : 0,
    categoryStatus: input.category === "status" ? 1 : 0,
    categorySkill: input.category === "skill" ? 1 : 0,
    categoryTitle: input.category === "title" ? 1 : 0,
  };
}

export function scoreQuestion(features: RankingFeatures, model: RankingModelState) {
  const raw = FEATURE_KEYS.reduce(
    (sum, key) => sum + model.weights[key] * features[key],
    0,
  );

  return {
    raw,
    probability: sigmoid(raw),
  };
}

export function trainRankingModel(
  model: RankingModelState,
  askedQuestions: Array<{ features: RankingFeatures }>,
  success: boolean,
): RankingModelState {
  const nextModel: RankingModelState = {
    ...model,
    weights: { ...model.weights },
  };

  const target = success ? 1 : 0;
  const totalQuestions = Math.max(askedQuestions.length, 1);

  askedQuestions.forEach((question, index) => {
    const { probability } = scoreQuestion(question.features, nextModel);
    const error = target - probability;
    const positionBonus = 1 - (index / totalQuestions) * 0.35;

    FEATURE_KEYS.forEach((key) => {
      nextModel.weights[key] = clampWeight(
        nextModel.weights[key] +
          LEARNING_RATE * error * question.features[key] * positionBonus,
      );
    });
  });

  return nextModel;
}

function sigmoid(value: number) {
  return 1 / (1 + Math.exp(-value));
}

function clamp(value: number) {
  return Math.max(0, Math.min(1, value));
}

function clampWeight(value: number) {
  return Math.max(-4, Math.min(4, value));
}
