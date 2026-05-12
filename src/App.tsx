import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { OpeningSequence } from "./components/OpeningSequence";
import { CONFIDENCE_THRESHOLD, MAX_QUESTIONS } from "./config";
import { createGuessingEngine } from "./lib/engine";
import { persistGameSessionToFirestore } from "./lib/firestorePersistence";
import {
  generateAnalystQuestionText,
  generateAnalystPredictionText,
  isGeminiConfigured,
} from "./lib/gemini";
import { isFirebaseConfigured } from "./lib/firebase";
import {
  loadQuestionWeights,
  loadRankingModel,
  loadQuestionWeightsFromFirestore,
  loadRankingModelFromFirestore,
  recordQuestionOutcome,
} from "./lib/storage";
import type {
  AnswerValue,
  ChatMessage,
  CloudSessionTurn,
  DatasetPayload,
  IPLPlayer,
  QuestionDefinition,
} from "./types";

type GamePhase = "intro" | "loading" | "question" | "guess" | "learn";

const ANSWER_LABELS: Record<AnswerValue, string> = {
  yes: "Yes",
  no: "No",
  maybe: "Maybe",
  dont_know: "Don't Know",
};

export default function App() {
  const [phase, setPhase] = useState<GamePhase>("intro");
  const [dataset, setDataset] = useState<DatasetPayload | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState<QuestionDefinition | null>(null);
  const [questionCount, setQuestionCount] = useState(0);
  const [guess, setGuess] = useState<IPLPlayer | null>(null);
  const [feedbackName, setFeedbackName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isThinking, setIsThinking] = useState(false);
  const [learnedWeights, setLearnedWeights] = useState(loadQuestionWeights());
  const [rankingModel, setRankingModel] = useState(loadRankingModel());
  const sessionIdRef = useRef<string>("");
  const sessionStartedAtRef = useRef<string>("");
  const turnsRef = useRef<CloudSessionTurn[]>([]);
  const activeQuestionTextRef = useRef<string>("");

  const engine = useMemo(() => {
    if (!dataset) {
      return null;
    }
    return createGuessingEngine(dataset.players, learnedWeights, rankingModel);
  }, [dataset, learnedWeights, rankingModel]);

  useEffect(() => {
    if (phase !== "loading") {
      return;
    }

    fetch("/data/ipl-players.json")
      .then((response) => {
        if (!response.ok) {
          throw new Error("Dataset load failed.");
        }
        return response.json() as Promise<DatasetPayload>;
      })
      .then((payload) => {
        setError(null);
        setDataset(payload);
      })
      .catch(() => {
        setError("The IPL player dataset is missing. Run `npm run prepare:data` first.");
      });
  }, [phase]);

  useEffect(() => {
    if (!isFirebaseConfigured()) {
      return;
    }

    let active = true;

    const loadCloudLearningState = async () => {
      try {
        const [cloudWeights, cloudRankingModel] = await Promise.all([
          loadQuestionWeightsFromFirestore(),
          loadRankingModelFromFirestore(),
        ]);

        if (!active) {
          return;
        }

        setLearnedWeights((current) => ({
          ...current,
          ...cloudWeights,
        }));
        setRankingModel(cloudRankingModel);
      } catch (error) {
        console.warn("Failed to load Firestore learning state:", error);
      }
    };

    void loadCloudLearningState();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!engine || !dataset) {
      return;
    }

    let active = true;

    const initializeSession = async () => {
      setIsThinking(true);
      const snapshot = engine.snapshot();
      if (!snapshot.question) {
        setError("No discriminating question could be generated from the current dataset.");
        setIsThinking(false);
        return;
      }

      sessionIdRef.current = crypto.randomUUID();
      sessionStartedAtRef.current = new Date().toISOString();
      turnsRef.current = [];

      const openingQuestion = await getDisplayQuestionText(
        snapshot.question,
        snapshot.questionCount,
        snapshot.bestPlayer,
      );

      if (!active) {
        return;
      }

      activeQuestionTextRef.current = openingQuestion;
      setMessages([
        {
          id: crypto.randomUUID(),
          role: "system",
          text: `Loaded ${dataset.playerCount} IPL players through ${dataset.latestSeason}.`,
        },
        {
          id: crypto.randomUUID(),
          role: "analyst",
          text: "Lock in one IPL player. I'll work like a seasoned analyst and narrow it down with the most informative question each time.",
        },
        {
          id: crypto.randomUUID(),
          role: "analyst",
          text: openingQuestion,
        },
      ]);
      setQuestion(snapshot.question);
      setQuestionCount(0);
      setPhase("question");
      setIsThinking(false);
    };

    void initializeSession();

    return () => {
      active = false;
    };
  }, [engine, dataset]);

  const submitAnswer = async (answer: AnswerValue) => {
    if (!engine || !question || isThinking) {
      return;
    }

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      text: ANSWER_LABELS[answer],
    };
    const nextSnapshot = engine.answerQuestion(question, answer);
    turnsRef.current = [
      ...turnsRef.current,
      {
        questionId: question.id,
        questionText: activeQuestionTextRef.current || question.prompt,
        answer,
      },
    ];
    setMessages((current) => [...current, userMessage]);
    setQuestionCount(nextSnapshot.questionCount);

    const shouldGuess =
      nextSnapshot.confidence >= CONFIDENCE_THRESHOLD ||
      nextSnapshot.questionCount >= MAX_QUESTIONS ||
      !nextSnapshot.question ||
      !nextSnapshot.bestPlayer;

    if (shouldGuess) {
      const guessedPlayer = nextSnapshot.bestPlayer;
      setGuess(guessedPlayer);
      setPhase("guess");

      const predictionText = guessedPlayer
        ? await getDisplayPredictionText(
            guessedPlayer,
            nextSnapshot.confidence,
            nextSnapshot.questionCount,
            nextSnapshot.bestPlayer,
          )
        : "I'm out of clean signals. Tell me who you picked and I'll learn from it.";

      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "analyst",
          text: predictionText,
        },
      ]);
      return;
    }

    const nextQuestion = nextSnapshot.question;
    if (!nextQuestion) {
      return;
    }

    setIsThinking(true);
    const nextQuestionText = await getDisplayQuestionText(
      nextQuestion,
      nextSnapshot.questionCount,
      nextSnapshot.bestPlayer,
    );
    activeQuestionTextRef.current = nextQuestionText;
    setQuestion(nextQuestion);
    setMessages((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        role: "analyst",
        text: nextQuestionText,
      },
    ]);
    setIsThinking(false);
  };

  const confirmGuess = (correct: boolean) => {
    if (!engine || !guess) {
      return;
    }

    if (correct) {
      void recordQuestionOutcome(
        engine.getAskedQuestions(),
        getPlayerDisplayName(guess),
        getPlayerDisplayName(guess),
        engine.getAnswers(),
        true,
      );
      void persistGameSession(true, guess.name);
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "user",
          text: "Yes",
        },
        {
          id: crypto.randomUUID(),
          role: "analyst",
          text: "That's the read. Spin the board again whenever you want another round.",
        },
      ]);
      resetRound();
      return;
    }

    setMessages((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        role: "user",
        text: "No",
      },
      {
        id: crypto.randomUUID(),
        role: "analyst",
        text: "Who was it? I'll store the question path and sharpen the next run.",
      },
    ]);
    setPhase("learn");
  };

  const submitLearning = () => {
    if (!engine || !guess || !feedbackName.trim()) {
      return;
    }

    void recordQuestionOutcome(
      engine.getAskedQuestions(),
      getPlayerDisplayName(guess),
      feedbackName.trim(),
      engine.getAnswers(),
      false,
    );
    void persistGameSession(false, feedbackName.trim());
    setMessages((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        role: "user",
        text: feedbackName.trim(),
      },
      {
        id: crypto.randomUUID(),
        role: "analyst",
        text: `Stored. Next time I'll use that miss against myself and ask sharper questions around ${feedbackName.trim()}.`,
      },
    ]);
    setFeedbackName("");
    resetRound();
  };

  const getDisplayQuestionText = async (
    nextQuestion: QuestionDefinition,
    nextQuestionCount: number,
    topPlayer: IPLPlayer | null,
  ) => {
    try {
      return await generateAnalystQuestionText({
        question: nextQuestion,
        questionCount: nextQuestionCount,
        topPlayer,
      });
    } catch {
      return nextQuestion.prompt;
    }
  };

  const getDisplayPredictionText = async (
    predictedPlayer: IPLPlayer,
    confidence: number,
    questionCount: number,
    topPlayer: IPLPlayer | null,
  ) => {
    if (!isGeminiConfigured()) {
      return `My strongest read is ${getPlayerDisplayName(predictedPlayer)}. Did I nail it?`;
    }

    try {
      return await generateAnalystPredictionText({
        playerName: getPlayerDisplayName(predictedPlayer),
        confidence,
        questionCount,
        topPlayer,
      });
    } catch {
      return `My strongest read is ${getPlayerDisplayName(predictedPlayer)}. Did I nail it?`;
    }
  };

  const getPlayerDisplayName = (player: IPLPlayer | null) => {
    if (!player) {
      return "that player";
    }

    const name = player.name?.trim();
    if (name && name.toUpperCase() !== "NA") {
      return name;
    }

    const fullName = player.full_name?.trim();
    if (fullName && fullName.toUpperCase() !== "NA") {
      return fullName;
    }

    return "that player";
  };

  const persistGameSession = async (success: boolean, correctPlayer: string | null) => {
    if (!engine || !guess || !sessionIdRef.current || !sessionStartedAtRef.current) {
      return;
    }

    await persistGameSessionToFirestore({
      sessionId: sessionIdRef.current,
      startedAt: sessionStartedAtRef.current,
      completedAt: new Date().toISOString(),
      success,
      guessedPlayer: getPlayerDisplayName(guess),
      correctPlayer,
      answers: engine.getAnswers(),
      turns: turnsRef.current,
      askedQuestions: engine.getAskedQuestions(),
    });
  };

  const resetRound = () => {
    setGuess(null);
    setQuestion(null);
    setQuestionCount(0);
    setPhase("loading");
    setDataset(null);
    activeQuestionTextRef.current = "";
    turnsRef.current = [];
  };

  return (
    <div className="min-h-screen overflow-hidden bg-stadium-sky text-white">
      <AnimatePresence>
        {phase === "intro" ? (
          <OpeningSequence key="intro" onComplete={() => setPhase("loading")} />
        ) : null}
      </AnimatePresence>

      <div className="absolute inset-0 stadium-grid opacity-25" />
      <div className="absolute left-1/2 top-0 h-80 w-80 -translate-x-1/2 rounded-full bg-neon/10 blur-3xl" />

      <main className="relative mx-auto flex min-h-screen max-w-6xl flex-col px-4 py-6 sm:px-6 lg:flex-row lg:gap-6 lg:px-10">
        <section className="mb-6 rounded-[2rem] border border-white/10 glass-panel p-6 shadow-glow lg:mb-0 lg:w-[26rem]">
          <p className="scoreboard-title text-5xl text-amberburst">IPL Mind Reader</p>
          <p className="mt-2 text-sm uppercase tracking-[0.35em] text-neon/80">
            Bayesian Cricket Analyst
          </p>
          <div className="mt-8 rounded-[1.6rem] border border-white/10 bg-white/5 p-5">
            <p className="text-xs uppercase tracking-[0.3em] text-slate-300">
              Question Meter
            </p>
            <div className="mt-4 flex items-end justify-between">
              <div>
                <p className="scoreboard-title text-6xl text-white">{questionCount}</p>
                <p className="text-sm text-slate-300">Questions used</p>
              </div>
              <p className="scoreboard-title text-4xl text-amberburst">/ {MAX_QUESTIONS}</p>
            </div>
            <div className="mt-4 h-3 rounded-full bg-white/10">
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-neon via-[#d6ff8d] to-amberburst"
                animate={{ width: `${Math.min((questionCount / MAX_QUESTIONS) * 100, 100)}%` }}
              />
            </div>
          </div>

          <div className="mt-6 rounded-[1.6rem] border border-white/10 bg-white/5 p-5">
            <p className="text-xs uppercase tracking-[0.3em] text-slate-300">Playbook</p>
            <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-200">
              <li>I only reason across IPL players from 2008 onward.</li>
              <li>Every question is chosen live from the dataset by expected information gain.</li>
              <li>Wrong guesses feed local learning so future sessions weight questions better.</li>
            </ul>
          </div>
        </section>

        <section className="flex-1 rounded-[2rem] border border-white/10 glass-panel p-4 shadow-glow sm:p-6">
          <div className="flex h-full flex-col">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-4">
              <div>
                <p className="text-xs uppercase tracking-[0.28em] text-slate-300">
                  Dugout Chat
                </p>
                <h1 className="scoreboard-title text-4xl text-white">One Question At A Time</h1>
              </div>
              <div className="rounded-full border border-neon/30 bg-neon/10 px-4 py-2 text-xs uppercase tracking-[0.3em] text-neon">
                Adaptive Mode
              </div>
            </div>

            <div className="mb-4 flex flex-wrap gap-2">
              <div className={`rounded-full px-3 py-1 text-[11px] uppercase tracking-[0.25em] ${isGeminiConfigured() ? "border border-cyan-300/40 bg-cyan-300/10 text-cyan-200" : "border border-white/10 bg-white/5 text-slate-400"}`}>
                Gemini {isGeminiConfigured() ? "On" : "Off"}
              </div>
              <div className={`rounded-full px-3 py-1 text-[11px] uppercase tracking-[0.25em] ${isFirebaseConfigured() ? "border border-emerald-300/40 bg-emerald-300/10 text-emerald-200" : "border border-white/10 bg-white/5 text-slate-400"}`}>
                Firestore {isFirebaseConfigured() ? "On" : "Off"}
              </div>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto pr-1">
              {messages.map((message) => (
                <motion.div
                  key={message.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`max-w-[88%] rounded-[1.5rem] px-4 py-3 text-sm leading-6 ${
                    message.role === "user"
                      ? "ml-auto bg-amberburst text-slate-950"
                      : message.role === "system"
                        ? "mx-auto bg-white/5 text-center text-slate-300"
                        : "bg-white/10 text-slate-100"
                  }`}
                >
                  {message.text}
                </motion.div>
              ))}
              {error ? (
                <div className="rounded-[1.5rem] border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                  {error}
                </div>
              ) : null}
            </div>

            <div className="mt-5 border-t border-white/10 pt-4">
              {phase === "question" ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {(Object.keys(ANSWER_LABELS) as AnswerValue[]).map((answer) => (
                    <button
                      key={answer}
                      type="button"
                      onClick={() => submitAnswer(answer)}
                      disabled={isThinking}
                      className="rounded-[1.3rem] border border-white/10 bg-white/10 px-4 py-3 text-left text-sm font-medium transition hover:-translate-y-0.5 hover:border-neon/40 hover:bg-neon/10"
                    >
                      {ANSWER_LABELS[answer]}
                    </button>
                  ))}
                </div>
              ) : null}

              {phase === "question" && isThinking ? (
                <div className="mt-3 rounded-[1.3rem] bg-white/8 px-4 py-3 text-sm text-slate-300">
                  Framing the next question with Gemini...
                </div>
              ) : null}

              {phase === "guess" ? (
                <div className="flex flex-col gap-3 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => confirmGuess(true)}
                    className="rounded-[1.3rem] bg-neon px-5 py-3 text-sm font-semibold text-slate-950 transition hover:brightness-110"
                  >
                    Yes, that's right
                  </button>
                  <button
                    type="button"
                    onClick={() => confirmGuess(false)}
                    className="rounded-[1.3rem] border border-white/15 bg-white/8 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/12"
                  >
                    No, learn from it
                  </button>
                </div>
              ) : null}

              {phase === "learn" ? (
                <div className="flex flex-col gap-3 sm:flex-row">
                  <input
                    value={feedbackName}
                    onChange={(event) => setFeedbackName(event.target.value)}
                    placeholder="Enter the correct IPL player"
                    className="min-w-0 flex-1 rounded-[1.3rem] border border-white/15 bg-white/8 px-4 py-3 text-sm text-white outline-none placeholder:text-slate-400 focus:border-neon/45"
                  />
                  <button
                    type="button"
                    onClick={submitLearning}
                    className="rounded-[1.3rem] bg-amberburst px-5 py-3 text-sm font-semibold text-slate-950 transition hover:brightness-110"
                  >
                    Save Learning
                  </button>
                </div>
              ) : null}

              {phase === "loading" ? (
                <div className="rounded-[1.3rem] bg-white/8 px-4 py-3 text-sm text-slate-300">
                  Loading the IPL player intelligence layer...
                </div>
              ) : null}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
