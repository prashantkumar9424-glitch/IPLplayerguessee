import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import type { IPLPlayer, QuestionDefinition } from "../types";

const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
const model = import.meta.env.VITE_GEMINI_MODEL || "gemini-2.5-flash";

let client: GoogleGenAI | null = null;

function getClient() {
  if (!apiKey) {
    return null;
  }

  if (!client) {
    client = new GoogleGenAI({ apiKey });
  }

  return client;
}

export function isGeminiConfigured() {
  return Boolean(apiKey);
}

export async function generateAnalystQuestionText(input: {
  question: QuestionDefinition;
  questionCount: number;
  topPlayer: IPLPlayer | null;
}) {
  const ai = getClient();
  if (!ai) {
    return input.question.prompt;
  }

  const hint = input.topPlayer
    ? `Current frontrunner context: role=${input.topPlayer.role.join("/")}, teams=${input.topPlayer.teams.slice(0, 3).join(", ")}, nationality=${input.topPlayer.nationality}.`
    : "No strong frontrunner yet.";

  const response = await ai.models.generateContent({
    model,
    contents: [
      `Generate a concise IPL player-guessing question in the voice of a seasoned analyst.`,
      `Question ID: ${input.question.id}`,
      `Category: ${input.question.category}`,
      `Canonical question: ${input.question.prompt}`,
      `Question number: ${input.questionCount + 1}`,
      hint,
      "Rules: ask exactly one yes/no style question, do not mention candidate names, keep it under 18 words, keep the original meaning, return only the final question.",
    ].join("\n"),
    config: {
      temperature: 0.45,
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.MEDIUM,
      },
    },
  });

  return response.text?.trim() || input.question.prompt;
}

export async function generateAnalystPredictionText(input: {
  playerName: string;
  confidence: number;
  questionCount: number;
  topPlayer: IPLPlayer | null;
}) {
  const ai = getClient();
  if (!ai) {
    return `My strongest read is ${input.playerName}. Did I nail it?`;
  }

  const hint = input.topPlayer
    ? `Current frontrunner context: role=${input.topPlayer.role.join("/")}, teams=${input.topPlayer.teams.slice(0, 3).join(", ")}, nationality=${input.topPlayer.nationality}.`
    : "No strong frontrunner yet.";

  const response = await ai.models.generateContent({
    model,
    contents: [
      `Present a confident IPL analyst prediction in clear, concise language.`,
      `Prediction: ${input.playerName}`,
      `Confidence: ${Math.round(input.confidence * 100)}%`,
      `Questions asked: ${input.questionCount}`,
      hint,
      "Rules: keep it under 20 words, use a natural analyst voice, do not mention internal probabilities, return only the final sentence.",
    ].join("\n"),
    config: {
      temperature: 0.35,
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.LOW,
      },
    },
  });

  return response.text?.trim() || `My strongest read is ${input.playerName}. Did I nail it?`;
}
