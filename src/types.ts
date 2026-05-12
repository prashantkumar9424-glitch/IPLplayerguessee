export type AnswerValue = "yes" | "no" | "maybe" | "dont_know";

export type IPLPlayer = {
  id: string;
  name: string;
  full_name: string;
  nationality: string;
  country: "India" | "Overseas";
  role: Array<"Batsman" | "Bowler" | "All-rounder" | "Wicketkeeper">;
  batting_style: "Right" | "Left";
  bowling_style: "Fast" | "Spin" | "None";
  teams: string[];
  primary_team: string | null;
  captain: boolean;
  ipl_titles: number;
  orange_cap: boolean;
  purple_cap: boolean;
  batting_position: "Top" | "Middle" | "Lower";
  death_overs_specialist: boolean;
  finisher: boolean;
  active: boolean;
  seasons_played: number[];
  debut_season: number;
  last_season: number;
  career_runs: number;
  career_wickets: number;
  stumpings: number;
  metadata: {
    career_balls_faced: number;
    career_legal_balls_bowled: number;
    death_runs: number;
    death_balls_faced: number;
    death_balls_bowled: number;
    death_wickets: number;
    catches: number;
    raw_batting_style?: string | null;
    raw_bowling_style?: string | null;
    raw_playing_role?: string | null;
  };
};

export type DatasetPayload = {
  generatedAt: string;
  latestSeason: number;
  playerCount: number;
  titleSeasons: number[];
  players: IPLPlayer[];
};

export type QuestionDefinition = {
  id: string;
  prompt: string;
  evaluate: (player: IPLPlayer) => boolean;
  category?: QuestionCategory;
};

export type QuestionCategory =
  | "country"
  | "role"
  | "style"
  | "team"
  | "award"
  | "era"
  | "status"
  | "skill"
  | "title";

export type RankingFeatureKey =
  | "bias"
  | "infoGain"
  | "balance"
  | "effectiveness"
  | "questionProgress"
  | "remainingEntropy"
  | "candidateRatio"
  | "categoryCountry"
  | "categoryRole"
  | "categoryStyle"
  | "categoryTeam"
  | "categoryAward"
  | "categoryEra"
  | "categoryStatus"
  | "categorySkill"
  | "categoryTitle";

export type RankingFeatures = Record<RankingFeatureKey, number>;

export type AskedQuestionRecord = {
  id: string;
  features: RankingFeatures;
};

export type ChatMessage = {
  id: string;
  role: "analyst" | "user" | "system";
  text: string;
};

export type CloudSessionTurn = {
  questionId: string;
  questionText: string;
  answer: AnswerValue;
};

export type CloudGameSession = {
  sessionId: string;
  startedAt: string;
  completedAt: string;
  success: boolean;
  guessedPlayer: string;
  correctPlayer: string | null;
  answers: AnswerValue[];
  turns: CloudSessionTurn[];
  askedQuestions: AskedQuestionRecord[];
};

export type LearnedQuestionWeight = {
  wins: number;
  losses: number;
};

export type RankingModelState = {
  version: number;
  weights: RankingFeatures;
};
