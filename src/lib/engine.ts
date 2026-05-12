import type {
  AnswerValue,
  AskedQuestionRecord,
  IPLPlayer,
  LearnedQuestionWeight,
  QuestionDefinition,
  RankingModelState,
} from "../types";
import { buildQuestionPool, type QuestionCandidate } from "./questions";
import { buildRankingFeatures, scoreQuestion } from "./rankingModel";

type EngineState = {
  probabilities: number[];
  askedQuestionIds: string[];
  askedQuestions: AskedQuestionRecord[];
  answers: AnswerValue[];
};

type EngineSnapshot = {
  question: QuestionDefinition | null;
  confidence: number;
  bestPlayer: IPLPlayer | null;
  questionCount: number;
};

const ANSWER_LIKELIHOODS: Record<AnswerValue, { truthy: number; falsy: number }> = {
  yes: { truthy: 0.92, falsy: 0.08 },
  no: { truthy: 0.08, falsy: 0.92 },
  maybe: { truthy: 0.6, falsy: 0.4 },
  dont_know: { truthy: 1, falsy: 1 },
};

export function createGuessingEngine(
  players: IPLPlayer[],
  learnedWeights: Record<string, LearnedQuestionWeight>,
  rankingModel: RankingModelState,
) {
  const maxEntropy = Math.log2(players.length);
  type RankedQuestionCandidate = QuestionCandidate & {
    features: AskedQuestionRecord["features"];
    modelScore: number;
  };

  let state: EngineState = {
    probabilities: Array.from({ length: players.length }, () => 1 / players.length),
    askedQuestionIds: [],
    askedQuestions: [],
    answers: [],
  };

  const getBestPlayer = () => {
    let bestIndex = 0;
    for (let index = 1; index < state.probabilities.length; index += 1) {
      if (state.probabilities[index] > state.probabilities[bestIndex]) {
        bestIndex = index;
      }
    }
    return {
      player: players[bestIndex] ?? null,
      probability: state.probabilities[bestIndex] ?? 0,
    };
  };

  const rankQuestionCandidates = (): RankedQuestionCandidate[] => {
    const currentEntropy = entropy(state.probabilities);
    const questionPool = buildQuestionPool(
      players,
      new Set(state.askedQuestionIds),
      learnedWeights,
    );

    return questionPool
      .map((question) => {
        const infoGain = expectedInformationGain(
          players,
          state.probabilities,
          question,
          currentEntropy,
        );
        const truthProbability = probabilityMassForQuestion(
          players,
          state.probabilities,
          question,
        );
        const features = buildRankingFeatures({
          normalizedInfoGain: currentEntropy > 0 ? infoGain / currentEntropy : 0,
          truthRatio: question.truthRatio,
          effectiveness: normalizeEffectiveness(question.weight),
          questionCount: state.askedQuestionIds.length,
          remainingEntropy: maxEntropy > 0 ? currentEntropy / maxEntropy : 0,
          candidateRatio: truthProbability,
          category: question.category,
        });

        return {
          ...question,
          features,
          modelScore: scoreQuestion(features, rankingModel).raw,
        };
      })
      .sort((left, right) => right.modelScore - left.modelScore);
  };

  const selectNextQuestion = (
    rankedQuestions: RankedQuestionCandidate[],
  ): RankedQuestionCandidate | null => {
    if (rankedQuestions.length === 0) {
      return null;
    }

    const topCount = Math.min(10, rankedQuestions.length);
    const topCandidates = rankedQuestions.slice(0, topCount);
    const scores = topCandidates.map((candidate) => candidate.modelScore);
    const minScore = Math.min(...scores);
    const weights = scores.map((score) => score - minScore + 1e-6);
    const totalWeight = weights.reduce((sum, value) => sum + value, 0);
    const threshold = Math.random() * totalWeight;

    let running = 0;
    for (let index = 0; index < topCandidates.length; index += 1) {
      running += weights[index];
      if (threshold <= running) {
        return topCandidates[index];
      }
    }

    return topCandidates[topCandidates.length - 1];
  };

  const getNextQuestion = (): QuestionDefinition | null => {
    return selectNextQuestion(rankQuestionCandidates()) ?? null;
  };

  const snapshot = (): EngineSnapshot => {
    const best = getBestPlayer();
    return {
      question: getNextQuestion(),
      confidence: best.probability,
      bestPlayer: best.player,
      questionCount: state.askedQuestionIds.length,
    };
  };

  return {
    answerQuestion(question: QuestionDefinition, answer: AnswerValue) {
      state = applySoftBayesUpdate(players, state, question, answer);
      return snapshot();
    },
    snapshot,
    getAskedQuestionIds() {
      return [...state.askedQuestionIds];
    },
    getAskedQuestions() {
      return [...state.askedQuestions];
    },
    getAnswers() {
      return [...state.answers];
    },
  };

  function applySoftBayesUpdate(
    localPlayers: IPLPlayer[],
    localState: EngineState,
    question: QuestionDefinition,
    answer: AnswerValue,
  ): EngineState {
    const rankedQuestions = rankQuestionCandidates();
    const matchedQuestion = rankedQuestions.find((candidate) => candidate.id === question.id);
    const likelihood = ANSWER_LIKELIHOODS[answer];
    const nextProbabilities = localState.probabilities.map((probability, index) => {
      const matches = question.evaluate(localPlayers[index]);
      return probability * (matches ? likelihood.truthy : likelihood.falsy);
    });

    return {
      probabilities: normalize(nextProbabilities),
      askedQuestionIds: [...localState.askedQuestionIds, question.id],
      askedQuestions: matchedQuestion
        ? [
            ...localState.askedQuestions,
            { id: matchedQuestion.id, features: matchedQuestion.features },
          ]
        : localState.askedQuestions,
      answers: [...localState.answers, answer],
    };
  }
}

function expectedInformationGain(
  players: IPLPlayer[],
  probabilities: number[],
  question: QuestionDefinition,
  currentEntropy: number,
) {
  let expectedEntropy = 0;

  for (const answer of Object.keys(ANSWER_LIKELIHOODS) as AnswerValue[]) {
    const likelihood = ANSWER_LIKELIHOODS[answer];
    const weightedProbabilities = probabilities.map((probability, index) => {
      const matches = question.evaluate(players[index]);
      return probability * (matches ? likelihood.truthy : likelihood.falsy);
    });

    const responseProbability = weightedProbabilities.reduce(
      (sum, value) => sum + value,
      0,
    );
    if (responseProbability === 0) {
      continue;
    }

    expectedEntropy +=
      responseProbability * entropy(normalize(weightedProbabilities));
  }

  return currentEntropy - expectedEntropy;
}

function normalize(values: number[]): number[] {
  const sum = values.reduce((total, value) => total + value, 0);
  if (!sum) {
    return Array.from({ length: values.length }, () => 1 / values.length);
  }
  return values.map((value) => value / sum);
}

function entropy(probabilities: number[]) {
  return probabilities.reduce((total, probability) => {
    if (probability <= 0) {
      return total;
    }
    return total - probability * Math.log2(probability);
  }, 0);
}

function probabilityMassForQuestion(
  players: IPLPlayer[],
  probabilities: number[],
  question: QuestionDefinition,
) {
  return probabilities.reduce((sum, probability, index) => {
    return question.evaluate(players[index]) ? sum + probability : sum;
  }, 0);
}

function normalizeEffectiveness(weight: number) {
  return Math.max(0, Math.min(1, (weight - 0.7) / 0.65));
}
