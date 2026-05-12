import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { MAX_QUESTIONS } from "../config";
import { FireworksCanvas } from "./FireworksCanvas";

type OpeningSequenceProps = {
  onComplete: () => void;
};

export function OpeningSequence({ onComplete }: OpeningSequenceProps) {
  const [showFireworks, setShowFireworks] = useState(0);
  const [showText, setShowText] = useState(false);

  useEffect(() => {
    const impactTimer = window.setTimeout(() => setShowFireworks((value) => value + 1), 1400);
    const textTimer = window.setTimeout(() => setShowText(true), 1900);
    const doneTimer = window.setTimeout(onComplete, 4700);

    return () => {
      window.clearTimeout(impactTimer);
      window.clearTimeout(textTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onComplete]);

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-stadium-sky">
      <FireworksCanvas trigger={showFireworks} />
      <div className="absolute inset-0 stadium-grid opacity-40" />
      <div className="absolute inset-x-0 bottom-0 h-[42%] bg-[radial-gradient(circle_at_center,rgba(37,124,69,0.75),rgba(12,57,29,0.95))]" />
      <div className="absolute inset-x-10 bottom-[18%] h-40 rounded-[50%] border border-white/10 bg-white/5 blur-3xl" />

      <div className="absolute inset-x-0 bottom-[12%] flex justify-center">
        <motion.svg
          viewBox="0 0 220 240"
          className="h-64 w-64 drop-shadow-[0_0_24px_rgba(0,0,0,0.35)]"
          initial={{ x: -10, rotate: 0 }}
          animate={{ x: [0, 12, 0], rotate: [0, -6, 8] }}
          transition={{ duration: 1.2, ease: "easeInOut" }}
        >
          <circle cx="108" cy="28" r="16" fill="#08111a" />
          <path
            d="M103 46 L118 46 L128 108 L116 108 L111 75 L93 116 L82 109 L96 69 Z"
            fill="#08111a"
          />
          <path d="M86 118 L102 123 L86 197 L71 193 Z" fill="#08111a" />
          <path d="M116 117 L132 111 L149 198 L133 201 Z" fill="#08111a" />
          <rect
            x="122"
            y="56"
            width="15"
            height="114"
            rx="7"
            transform="rotate(-33 122 56)"
            fill="#122a1a"
          />
        </motion.svg>
      </div>

      <motion.div
        className="absolute bottom-[30%] left-[41%] h-4 w-4 rounded-full bg-amberburst shadow-[0_0_24px_rgba(255,179,77,0.95)]"
        initial={{ x: 0, y: 0, scale: 0.7 }}
        animate={{
          x: [0, 18, 160, 340],
          y: [0, -8, -136, -245],
          scale: [0.8, 1.1, 1.2, 0.65],
        }}
        transition={{ duration: 1.7, ease: "easeOut" }}
      />

      <motion.div
        className="absolute inset-x-0 top-[16%] text-center"
        initial={{ opacity: 0, y: 16 }}
        animate={showText ? { opacity: 1, y: 0 } : {}}
        transition={{ duration: 0.9, ease: "easeOut" }}
      >
        <p className="scoreboard-title text-6xl text-white sm:text-7xl">
          Think Of An IPL Player...
        </p>
        <p className="mt-3 text-lg text-slate-200 sm:text-2xl">
          I will guess it in under {MAX_QUESTIONS} questions.
        </p>
      </motion.div>

      <button
        type="button"
        onClick={onComplete}
        className="absolute right-5 top-5 rounded-full border border-white/20 px-4 py-2 text-sm text-white/80 transition hover:border-white/40 hover:text-white"
      >
        Skip Intro
      </button>
    </div>
  );
}
