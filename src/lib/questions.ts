import type {
  IPLPlayer,
  LearnedQuestionWeight,
  QuestionCategory,
  QuestionDefinition,
} from "../types";
import { getQuestionEffectiveness } from "./storage";

export type QuestionCandidate = QuestionDefinition & {
  weight: number;
  truthRatio: number;
  category: QuestionCategory;
};

const BOOLEAN_PROMPTS: Array<{
  id: string;
  prompt: string;
  category: QuestionCategory;
  evaluate: (player: IPLPlayer) => boolean;
}> = [
  {
    id: "country:overseas",
    prompt: "Is your player an overseas cricketer?",
    category: "country",
    evaluate: (player) => player.country === "Overseas",
  },
  {
    id: "captain:true",
    prompt: "Has your player ever captained an IPL team?",
    category: "skill",
    evaluate: (player) => player.captain,
  },
  {
    id: "orange_cap:true",
    prompt: "Has your player ever finished a season with the Orange Cap?",
    category: "award",
    evaluate: (player) => player.orange_cap,
  },
  {
    id: "purple_cap:true",
    prompt: "Has your player ever finished a season with the Purple Cap?",
    category: "award",
    evaluate: (player) => player.purple_cap,
  },
  {
    id: "finisher:true",
    prompt: "Is your player known more as a finisher than an anchor?",
    category: "skill",
    evaluate: (player) => player.finisher,
  },
  {
    id: "death_overs_specialist:true",
    prompt: "Is your player strongly associated with bowling in the death overs?",
    category: "skill",
    evaluate: (player) => player.death_overs_specialist,
  },
  {
    id: "active:true",
    prompt: "Is your player still active in the recent IPL seasons?",
    category: "status",
    evaluate: (player) => player.active,
  },
];

export function buildQuestionPool(
  players: IPLPlayer[],
  askedQuestionIds: Set<string>,
  learnedWeights: Record<string, LearnedQuestionWeight>,
): QuestionCandidate[] {
  const questions: QuestionCandidate[] = [];
  const pushQuestion = (
    question: QuestionDefinition & { category: QuestionCategory },
  ) => {
    if (askedQuestionIds.has(question.id)) {
      return;
    }

    const truthRatio =
      players.filter((player) => question.evaluate(player)).length / players.length;
    if (truthRatio <= 0.1 || truthRatio >= 0.9) {
      return;
    }

    questions.push({
      ...question,
      weight: getQuestionEffectiveness(learnedWeights, question.id),
      truthRatio,
    });
  };

  for (const question of BOOLEAN_PROMPTS) {
    pushQuestion(question);
  }

  for (const role of ["Batsman", "Bowler", "All-rounder", "Wicketkeeper"] as const) {
    pushQuestion({
      id: `role:${role}`,
      prompt: `Would an IPL analyst call your player a ${role.toLowerCase()}?`,
      category: "role",
      evaluate: (player) => player.role.includes(role),
    });
  }

  for (const battingStyle of ["Left", "Right"] as const) {
    pushQuestion({
      id: `batting_style:${battingStyle}`,
      prompt: `Does your player bat ${battingStyle.toLowerCase()}-handed?`,
      category: "style",
      evaluate: (player) => player.batting_style === battingStyle,
    });
  }

  for (const bowlingStyle of ["Fast", "Spin", "None"] as const) {
    const phrasing =
      bowlingStyle === "None"
        ? "Does your player barely bowl in the IPL?"
        : `Is your player primarily a ${bowlingStyle.toLowerCase()} bowler?`;
    pushQuestion({
      id: `bowling_style:${bowlingStyle}`,
      prompt: phrasing,
      category: "style",
      evaluate: (player) => player.bowling_style === bowlingStyle,
    });
  }

  for (const position of ["Top", "Middle", "Lower"] as const) {
    pushQuestion({
      id: `batting_position:${position}`,
      prompt: `Does your player usually bat in the ${position.toLowerCase()} order?`,
      category: "skill",
      evaluate: (player) => player.batting_position === position,
    });
  }

  const topCountries = frequencyValues(players.map((player) => player.nationality), 8);
  for (const nationality of topCountries) {
    pushQuestion({
      id: `nationality:${nationality}`,
      prompt: `Is your player from ${nationality}?`,
      category: "country",
      evaluate: (player) => player.nationality === nationality,
    });
  }

  const topTeams = frequencyValues(
    players.flatMap((player) => player.teams),
    12,
  );
  for (const team of topTeams) {
    pushQuestion({
      id: `team:${team}`,
      prompt: `Has your player represented ${team} in the IPL?`,
      category: "team",
      evaluate: (player) => player.teams.includes(team),
    });
  }

  const titleThresholds = distinctThresholds(players.map((player) => player.ipl_titles));
  for (const threshold of titleThresholds) {
    pushQuestion({
      id: `ipl_titles>=${threshold}`,
      prompt:
        threshold === 1
          ? "Has your player won an IPL title?"
          : `Has your player won at least ${threshold} IPL titles?`,
      category: "title",
      evaluate: (player) => player.ipl_titles >= threshold,
    });
  }

  const careerRunThresholds = numericThresholds(players.map((player) => player.career_runs));
  for (const threshold of careerRunThresholds) {
    pushQuestion({
      id: `career_runs>=${threshold}`,
      prompt:
        threshold === 1000
          ? "Has your player scored at least 1000 IPL runs?"
          : `Has your player scored at least ${threshold} IPL runs?`,
      category: "skill",
      evaluate: (player) => player.career_runs >= threshold,
    });
  }

  const careerWicketThresholds = numericThresholds(players.map((player) => player.career_wickets));
  for (const threshold of careerWicketThresholds) {
    pushQuestion({
      id: `career_wickets>=${threshold}`,
      prompt:
        threshold === 50
          ? "Has your player taken at least 50 IPL wickets?"
          : `Has your player taken at least ${threshold} IPL wickets?`,
      category: "skill",
      evaluate: (player) => player.career_wickets >= threshold,
    });
  }

  const seasonCountThresholds = numericThresholds(players.map((player) => player.seasons_played.length));
  for (const threshold of seasonCountThresholds) {
    pushQuestion({
      id: `seasons_played>=${threshold}`,
      prompt:
        threshold === 5
          ? "Has your player appeared in at least 5 IPL seasons?"
          : `Has your player appeared in at least ${threshold} IPL seasons?`,
      category: "status",
      evaluate: (player) => player.seasons_played.length >= threshold,
    });
  }

  const catchesThresholds = numericThresholds(players.map((player) => player.metadata.catches));
  for (const threshold of catchesThresholds) {
    pushQuestion({
      id: `catches>=${threshold}`,
      prompt:
        threshold === 10
          ? "Has your player taken at least 10 IPL catches?"
          : `Has your player taken at least ${threshold} IPL catches?`,
      category: "skill",
      evaluate: (player) => player.metadata.catches >= threshold,
    });
  }

  const stumpingsThresholds = numericThresholds(players.map((player) => player.stumpings));
  for (const threshold of stumpingsThresholds) {
    pushQuestion({
      id: `stumpings>=${threshold}`,
      prompt:
        threshold === 1
          ? "Has your player made at least one IPL stumping?"
          : `Has your player made at least ${threshold} IPL stumpings?`,
      category: "skill",
      evaluate: (player) => player.stumpings >= threshold,
    });
  }

  const debutThresholds = seasonThresholds(players.map((player) => player.debut_season));
  for (const threshold of debutThresholds) {
    pushQuestion({
      id: `debut<=${threshold}`,
      prompt: `Did your player break into the IPL on or before ${threshold}?`,
      category: "era",
      evaluate: (player) => player.debut_season <= threshold,
    });
  }

  const latestThresholds = seasonThresholds(players.map((player) => player.last_season));
  for (const threshold of latestThresholds) {
    pushQuestion({
      id: `last>=${threshold}`,
      prompt: `Did your player feature in the IPL during ${threshold} or later?`,
      category: "status",
      evaluate: (player) => player.last_season >= threshold,
    });
  }

  return questions;
}

function numericThresholds(values: number[]): number[] {
  const filtered = [...new Set(values.filter((value) => value > 0))].sort((a, b) => a - b);
  if (filtered.length === 0) {
    return [];
  }

  if (filtered.length <= 4) {
    return filtered;
  }

  return [...new Set([
    filtered[0],
    filtered[Math.floor(filtered.length * 0.25)],
    filtered[Math.floor(filtered.length * 0.5)],
    filtered[Math.floor(filtered.length * 0.75)],
    filtered[filtered.length - 1],
  ])].sort((a, b) => a - b);
}

function frequencyValues(values: string[], limit: number): string[] {
  const counts = new Map<string, number>();
  for (const value of values) {
    if (!value || value === "Unknown") {
      continue;
    }
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, limit)
    .map(([value]) => value);
}

function distinctThresholds(values: number[]): number[] {
  const filtered = [...new Set(values.filter((value) => value > 0))].sort((a, b) => a - b);
  return filtered.filter(
    (value, index) =>
      index === 0 || index === filtered.length - 1 || index === Math.floor(filtered.length / 2),
  );
}

function seasonThresholds(values: number[]): number[] {
  const sorted = [...new Set(values)].sort((a, b) => a - b);
  if (sorted.length < 3) {
    return sorted.slice(0, 1);
  }

  return [...new Set([
    sorted[Math.floor(sorted.length * 0.25)],
    sorted[Math.floor(sorted.length * 0.5)],
    sorted[Math.floor(sorted.length * 0.75)],
  ])];
}
