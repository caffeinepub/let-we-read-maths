import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useGetAllBestScores, useSaveScore } from "../hooks/useQueries";

// ─── Types ───────────────────────────────────────────────────────────────────

type GameScreen = "home" | "quiz" | "end";
type DifficultyKey = "easy" | "medium" | "hard";
type AnswerState = "idle" | "correct" | "wrong" | "timeout";

interface Question {
  text: string;
  answer: string;
  choices: string[];
  isSimplify?: boolean;
}

interface GameResult {
  score: number;
  totalTime: number;
  difficulty: DifficultyKey;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DIFFICULTY_CONFIG = {
  easy: {
    label: "Easy",
    emoji: "😊",
    timer: 15,
    max: 10,
    ops: ["+", "-"] as const,
    color: "diff-easy",
    simplify: false,
  },
  medium: {
    label: "Medium",
    emoji: "🤔",
    timer: 12,
    max: 20,
    ops: ["+", "-", "×"] as const,
    color: "diff-medium",
    simplify: true,
  },
  hard: {
    label: "Hard",
    emoji: "🤯",
    timer: 10,
    max: 50,
    ops: ["+", "-", "×", "÷"] as const,
    color: "diff-hard",
    simplify: true,
  },
};

const TOTAL_QUESTIONS = 10;

// ─── Question Generator ───────────────────────────────────────────────────────

function randInt(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

function generateSimplifyQuestion(): Question {
  // Pick a simplified fraction first, then multiply by a factor
  const numerators = [1, 1, 2, 1, 3, 2, 1, 3, 2, 4];
  const denominators = [2, 3, 3, 4, 4, 5, 6, 5, 7, 5];
  const idx = randInt(0, numerators.length - 1);
  const simpNum = numerators[idx];
  const simpDen = denominators[idx];
  const factor = randInt(2, 5);
  const num = simpNum * factor;
  const den = simpDen * factor;
  const answer = `${simpNum}/${simpDen}`;

  // Generate 3 wrong fraction choices
  const wrongSet = new Set<string>();
  wrongSet.add(answer);
  const attempts = [
    [simpNum + 1, simpDen],
    [simpNum, simpDen + 1],
    [simpNum + 1, simpDen + 1],
    [simpNum + 2, simpDen + 2],
    [simpNum, simpDen + 2],
    [simpNum + 2, simpDen],
    [simpNum - 1 > 0 ? simpNum - 1 : simpNum + 3, simpDen + 1],
  ];
  const wrongs: string[] = [];
  for (const [wn, wd] of attempts) {
    if (wn > 0 && wd > 0 && wn !== wd) {
      const g = gcd(wn, wd);
      const reduced = `${wn / g}/${wd / g}`;
      if (!wrongSet.has(reduced)) {
        wrongSet.add(reduced);
        wrongs.push(reduced);
      }
    }
    if (wrongs.length >= 3) break;
  }
  // Fill remaining wrongs if needed
  let extra = 2;
  while (wrongs.length < 3) {
    const w = `${simpNum + extra}/${simpDen + extra}`;
    if (!wrongSet.has(w)) {
      wrongSet.add(w);
      wrongs.push(w);
    }
    extra++;
  }

  const choices = [answer, ...wrongs.slice(0, 3)].sort(
    () => Math.random() - 0.5,
  );

  return {
    text: `Simplify  ${num}/${den}`,
    answer,
    choices,
    isSimplify: true,
  };
}

function generateArithQuestion(difficulty: DifficultyKey): Question {
  const config = DIFFICULTY_CONFIG[difficulty];
  const ops = config.ops;
  const op = ops[Math.floor(Math.random() * ops.length)];
  const max = config.max;

  let a: number;
  let b: number;
  let answer: number;
  let text: string;

  if (op === "+") {
    a = randInt(1, max);
    b = randInt(1, max);
    answer = a + b;
    text = `${a} + ${b} = ?`;
  } else if (op === "-") {
    a = randInt(1, max);
    b = randInt(1, a);
    answer = a - b;
    text = `${a} − ${b} = ?`;
  } else if (op === "×") {
    a = randInt(1, Math.min(max, 12));
    b = randInt(1, Math.min(max, 12));
    answer = a * b;
    text = `${a} × ${b} = ?`;
  } else {
    b = randInt(1, Math.min(12, max));
    answer = randInt(1, Math.min(12, max));
    a = b * answer;
    text = `${a} ÷ ${b} = ?`;
  }

  const wrongSet = new Set<number>();
  while (wrongSet.size < 3) {
    const delta = randInt(-5, 5);
    const candidate = answer + delta;
    if (delta !== 0 && candidate > 0 && !wrongSet.has(candidate)) {
      wrongSet.add(candidate);
    }
  }
  const choices = [String(answer), ...Array.from(wrongSet).map(String)].sort(
    () => Math.random() - 0.5,
  );

  return { text, answer: String(answer), choices };
}

function generateQuestion(difficulty: DifficultyKey): Question {
  const config = DIFFICULTY_CONFIG[difficulty];
  // ~25% chance of simplify question for medium/hard
  if (config.simplify && Math.random() < 0.25) {
    return generateSimplifyQuestion();
  }
  return generateArithQuestion(difficulty);
}

function generateRound(difficulty: DifficultyKey): Question[] {
  return Array.from({ length: TOTAL_QUESTIONS }, () =>
    generateQuestion(difficulty),
  );
}

// ─── Floating Particle Background ────────────────────────────────────────────

const SYMBOLS = ["1", "2", "3", "+", "−", "×", "÷", "=", "★", "5", "7", "9"];

function FloatingParticles() {
  const particles = Array.from({ length: 20 }, (_, i) => ({
    id: i,
    symbol: SYMBOLS[i % SYMBOLS.length],
    x: (i * 5.2 + 3) % 100,
    delay: (i * 0.37) % 4,
    duration: 6 + (i % 5),
    size: 0.9 + (i % 4) * 0.3,
    opacity: 0.08 + (i % 3) * 0.06,
  }));

  return (
    <div
      className="fixed inset-0 pointer-events-none overflow-hidden z-0"
      aria-hidden
    >
      {particles.map((p) => (
        <motion.div
          key={p.id}
          className="absolute font-display select-none"
          style={{
            left: `${p.x}%`,
            bottom: "-5%",
            fontSize: `${p.size * 2.5}rem`,
            opacity: p.opacity,
            color: `oklch(0.55 0.22 ${(p.id * 37 + 200) % 360})`,
          }}
          animate={{ y: ["-10vh", "-110vh"] }}
          transition={{
            duration: p.duration,
            delay: p.delay,
            repeat: Number.POSITIVE_INFINITY,
            ease: "linear",
          }}
        >
          {p.symbol}
        </motion.div>
      ))}
    </div>
  );
}

// ─── Fraction Display ─────────────────────────────────────────────────────────

function FractionDisplay({
  value,
  size = "normal",
}: { value: string; size?: "normal" | "large" }) {
  const parts = value.split("/");
  if (parts.length !== 2) return <span>{value}</span>;
  const [num, den] = parts;
  const textSize = size === "large" ? "text-2xl" : "text-lg";
  const lineH = size === "large" ? "h-[3px]" : "h-[2px]";
  return (
    <span className="inline-flex flex-col items-center leading-none mx-1">
      <span className={`font-display ${textSize} leading-tight`}>{num}</span>
      <span className={`w-full ${lineH} bg-current block my-0.5`} />
      <span className={`font-display ${textSize} leading-tight`}>{den}</span>
    </span>
  );
}

// ─── Star Rating Component ────────────────────────────────────────────────────

function StarRating({ stars }: { stars: number }) {
  return (
    <div className="flex gap-3 justify-center">
      {[1, 2, 3].map((s) => (
        <motion.span
          key={s}
          className="text-5xl"
          initial={{ scale: 0, rotate: -30, opacity: 0 }}
          animate={
            s <= stars
              ? { scale: 1, rotate: 0, opacity: 1 }
              : { scale: 0.7, opacity: 0.3 }
          }
          transition={{ delay: s * 0.3, type: "spring", stiffness: 300 }}
        >
          ⭐
        </motion.span>
      ))}
    </div>
  );
}

// ─── Home Screen ──────────────────────────────────────────────────────────────

function HomeScreen({
  onStart,
  bestScores,
}: {
  onStart: (d: DifficultyKey) => void;
  bestScores: Record<DifficultyKey, number | null>;
}) {
  const [selected, setSelected] = useState<DifficultyKey>("easy");

  const diffCards = [
    {
      key: "easy" as const,
      bg: "bg-[oklch(0.88_0.18_145)]",
      border: "border-[oklch(0.65_0.25_145)]",
      shadow: "shadow-[0_6px_0_oklch(0.55_0.25_145)]",
      hover:
        "hover:shadow-[0_3px_0_oklch(0.55_0.25_145)] hover:translate-y-[3px]",
    },
    {
      key: "medium" as const,
      bg: "bg-[oklch(0.88_0.18_60)]",
      border: "border-[oklch(0.65_0.25_60)]",
      shadow: "shadow-[0_6px_0_oklch(0.55_0.25_60)]",
      hover:
        "hover:shadow-[0_3px_0_oklch(0.55_0.25_60)] hover:translate-y-[3px]",
    },
    {
      key: "hard" as const,
      bg: "bg-[oklch(0.85_0.22_320)]",
      border: "border-[oklch(0.62_0.28_320)]",
      shadow: "shadow-[0_6px_0_oklch(0.52_0.28_320)]",
      hover:
        "hover:shadow-[0_3px_0_oklch(0.52_0.28_320)] hover:translate-y-[3px]",
    },
  ];

  return (
    <motion.div
      className="flex flex-col items-center gap-8 px-4 py-8 w-full max-w-lg mx-auto"
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -30 }}
    >
      {/* Title */}
      <motion.div
        className="text-center"
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 200 }}
      >
        <div className="text-5xl mb-2">🔢</div>
        <h1
          className="font-display text-4xl sm:text-5xl leading-tight"
          style={{
            background:
              "linear-gradient(90deg, oklch(0.6 0.28 25), oklch(0.65 0.28 85), oklch(0.55 0.28 145), oklch(0.55 0.25 210), oklch(0.58 0.28 290))",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            backgroundClip: "text",
            filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.15))",
          }}
        >
          LET WE READ MATHS
        </h1>
        <p className="text-muted-foreground font-body text-lg mt-2">
          Pick your level and start playing! 🚀
        </p>
      </motion.div>

      {/* Difficulty Cards */}
      <div className="grid grid-cols-3 gap-3 w-full">
        {diffCards.map(({ key, bg, border, shadow, hover }, i) => {
          const conf = DIFFICULTY_CONFIG[key];
          const best = bestScores[key];
          const isSelected = selected === key;
          return (
            <motion.button
              key={key}
              data-ocid={`home.${key}.button`}
              className={`
                relative flex flex-col items-center gap-2 p-4 rounded-2xl border-4 cursor-pointer
                font-body transition-all duration-150
                ${bg} ${border} ${shadow} ${hover}
                ${isSelected ? "ring-4 ring-offset-2 ring-foreground/30 scale-105" : "opacity-90"}
              `}
              onClick={() => setSelected(key)}
              whileTap={{ scale: 0.95 }}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.1 }}
            >
              <span className="text-3xl">{conf.emoji}</span>
              <span className="font-display text-xl text-foreground">
                {conf.label}
              </span>
              <span className="text-xs font-body text-foreground/70">
                {conf.timer}s / Q
              </span>
              {best !== null && (
                <div className="mt-1 bg-white/60 rounded-xl px-2 py-0.5 text-xs font-bold">
                  Best: {best}/10
                </div>
              )}
            </motion.button>
          );
        })}
      </div>

      {/* Info about selected */}
      <motion.div
        key={selected}
        className="bg-white/70 backdrop-blur rounded-2xl px-6 py-4 w-full text-center border border-white/80"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
      >
        <p className="font-body text-sm text-foreground/80">
          <strong>{DIFFICULTY_CONFIG[selected].label}:</strong> Numbers up to{" "}
          <strong>{DIFFICULTY_CONFIG[selected].max}</strong> • Operations:{" "}
          <strong>{DIFFICULTY_CONFIG[selected].ops.join(" ")}</strong>
          {DIFFICULTY_CONFIG[selected].simplify && (
            <>
              {" "}
              • <strong>Simplify fractions</strong> ✨
            </>
          )}{" "}
          • <strong>{DIFFICULTY_CONFIG[selected].timer}s</strong> per question
        </p>
      </motion.div>

      {/* Start Button */}
      <motion.button
        data-ocid="home.primary_button"
        className="
          w-full max-w-xs py-5 rounded-3xl font-display text-2xl text-white
          bg-[oklch(0.58_0.26_290)] border-b-[6px] border-[oklch(0.45_0.26_290)]
          hover:border-b-[3px] hover:translate-y-[3px] transition-all duration-100
          shadow-lg active:scale-95
        "
        onClick={() => onStart(selected)}
        whileHover={{ scale: 1.04 }}
        whileTap={{ scale: 0.96 }}
      >
        🎮 Start Game!
      </motion.button>

      <footer className="text-center text-xs text-foreground/40 font-body mt-2">
        © {new Date().getFullYear()}.{" "}
        <a
          href={`https://caffeine.ai?utm_source=caffeine-footer&utm_medium=referral&utm_content=${encodeURIComponent(typeof window !== "undefined" ? window.location.hostname : "")}`}
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-foreground/60"
        >
          Built with ❤️ using caffeine.ai
        </a>
      </footer>
    </motion.div>
  );
}

// ─── Quiz Screen ──────────────────────────────────────────────────────────────

function QuizScreen({
  questions,
  difficulty,
  onComplete,
}: {
  questions: Question[];
  difficulty: DifficultyKey;
  onComplete: (score: number, time: number) => void;
}) {
  const [questionIndex, setQuestionIndex] = useState(0);
  const [timerTrigger, setTimerTrigger] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [answerState, setAnswerState] = useState<AnswerState>("idle");
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState(DIFFICULTY_CONFIG[difficulty].timer);
  const [startTime] = useState(() => Date.now());

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const maxTime = DIFFICULTY_CONFIG[difficulty].timer;
  const currentQ = questions[questionIndex];

  const scoreRef = useRef(score);
  const answerStateRef = useRef(answerState);
  scoreRef.current = score;
  answerStateRef.current = answerState;

  const advanceQuestion = useCallback(
    (newScore: number) => {
      setTimeout(() => {
        if (questionIndex + 1 >= TOTAL_QUESTIONS) {
          const elapsed = Math.round((Date.now() - startTime) / 1000);
          onComplete(newScore, elapsed);
        } else {
          setQuestionIndex((i) => i + 1);
          setTimerTrigger((n) => n + 1);
          setAnswerState("idle");
          setSelectedChoice(null);
          setTimeLeft(maxTime);
        }
      }, 1200);
    },
    [questionIndex, startTime, onComplete, maxTime],
  );

  const handleAnswer = useCallback(
    (choice: string) => {
      if (answerState !== "idle") return;
      if (timerRef.current) clearInterval(timerRef.current);
      setSelectedChoice(choice);
      const isCorrect = choice === currentQ.answer;
      const newScore = isCorrect ? score + 1 : score;
      const newStreak = isCorrect ? streak + 1 : 0;
      setScore(newScore);
      setStreak(newStreak);
      setAnswerState(isCorrect ? "correct" : "wrong");
      advanceQuestion(newScore);
    },
    [answerState, currentQ.answer, score, streak, advanceQuestion],
  );

  const advanceRef = useRef(advanceQuestion);
  advanceRef.current = advanceQuestion;

  // biome-ignore lint/correctness/useExhaustiveDependencies: timerTrigger is used as a reset signal
  useEffect(() => {
    setTimeLeft(maxTime);
    timerRef.current = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(timerRef.current!);
          if (answerStateRef.current === "idle") {
            setAnswerState("timeout");
            setStreak(0);
            advanceRef.current(scoreRef.current);
          }
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [timerTrigger, maxTime]);

  const timerPct = (timeLeft / maxTime) * 100;
  const timerColor =
    timerPct > 60
      ? "oklch(0.65 0.25 145)"
      : timerPct > 30
        ? "oklch(0.72 0.22 60)"
        : "oklch(0.62 0.28 25)";

  const choiceColors = [
    {
      base: "bg-[oklch(0.9_0.12_200)]",
      border: "border-[oklch(0.65_0.2_200)]",
      shadow: "shadow-[0_5px_0_oklch(0.5_0.2_200)]",
    },
    {
      base: "bg-[oklch(0.9_0.12_320)]",
      border: "border-[oklch(0.65_0.2_320)]",
      shadow: "shadow-[0_5px_0_oklch(0.5_0.2_320)]",
    },
    {
      base: "bg-[oklch(0.9_0.12_60)]",
      border: "border-[oklch(0.65_0.2_60)]",
      shadow: "shadow-[0_5px_0_oklch(0.5_0.2_60)]",
    },
    {
      base: "bg-[oklch(0.9_0.12_145)]",
      border: "border-[oklch(0.65_0.2_145)]",
      shadow: "shadow-[0_5px_0_oklch(0.5_0.2_145)]",
    },
  ];

  return (
    <motion.div
      className="flex flex-col items-center gap-5 px-4 py-6 w-full max-w-lg mx-auto"
      initial={{ opacity: 0, x: 60 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -60 }}
    >
      {/* Top bar */}
      <div className="flex items-center justify-between w-full">
        <div className="bg-white/70 backdrop-blur rounded-xl px-3 py-1.5 font-body text-sm font-bold">
          ❓ Q {questionIndex + 1}/{TOTAL_QUESTIONS}
        </div>
        <div className="bg-white/70 backdrop-blur rounded-xl px-3 py-1.5 font-body text-sm font-bold">
          Score: <span className="text-[oklch(0.55_0.28_290)]">{score}</span>
        </div>
      </div>

      {/* Progress bar */}
      <div className="w-full h-3 bg-white/50 rounded-full overflow-hidden border border-white/60">
        <motion.div
          className="h-full rounded-full"
          style={{
            background:
              "linear-gradient(90deg, oklch(0.58 0.26 290), oklch(0.65 0.25 145))",
          }}
          animate={{ width: `${(questionIndex / TOTAL_QUESTIONS) * 100}%` }}
          transition={{ duration: 0.4 }}
        />
      </div>

      {/* Timer arc */}
      <div className="flex items-center gap-3">
        <div className="relative w-14 h-14">
          <svg
            className="w-full h-full -rotate-90"
            viewBox="0 0 56 56"
            role="img"
            aria-label={`Timer: ${timeLeft} seconds remaining`}
          >
            <circle
              cx="28"
              cy="28"
              r="24"
              fill="none"
              stroke="rgba(0,0,0,0.1)"
              strokeWidth="5"
            />
            <motion.circle
              cx="28"
              cy="28"
              r="24"
              fill="none"
              stroke={timerColor}
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={`${2 * Math.PI * 24}`}
              animate={{
                strokeDashoffset: `${2 * Math.PI * 24 * (1 - timerPct / 100)}`,
              }}
              transition={{ duration: 0.5 }}
            />
          </svg>
          <div
            className="absolute inset-0 flex items-center justify-center font-display text-lg"
            style={{ color: timerColor }}
          >
            {timeLeft}
          </div>
        </div>
        {streak >= 2 && (
          <motion.div
            className="bg-[oklch(0.88_0.18_60)] border-2 border-[oklch(0.65_0.25_60)] rounded-xl px-3 py-1 font-display text-base"
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            key={streak}
          >
            🔥 x{streak} Streak!
          </motion.div>
        )}
      </div>

      {/* Question */}
      <AnimatePresence mode="wait">
        <motion.div
          key={questionIndex}
          className="w-full bg-white/80 backdrop-blur rounded-3xl border-4 border-white shadow-xl p-8 text-center"
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.85, opacity: 0 }}
          transition={{ type: "spring", stiffness: 300 }}
        >
          {currentQ.isSimplify ? (
            <div
              className="flex items-center justify-center gap-3"
              style={{
                color: "oklch(0.45 0.28 290)",
              }}
            >
              <span className="font-display text-3xl sm:text-4xl">
                Simplify
              </span>
              <FractionDisplay
                value={currentQ.text.split("  ")[1]}
                size="large"
              />
              <span className="font-display text-3xl sm:text-4xl">= ?</span>
            </div>
          ) : (
            <p
              className="font-display text-5xl sm:text-6xl"
              style={{
                background:
                  "linear-gradient(135deg, oklch(0.45 0.28 290), oklch(0.55 0.28 25))",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
                backgroundClip: "text",
              }}
            >
              {currentQ.text}
            </p>
          )}
          {answerState === "correct" && (
            <motion.p
              className="text-2xl mt-3"
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
            >
              ⭐ Correct! 🎉
            </motion.p>
          )}
          {(answerState === "wrong" || answerState === "timeout") && (
            <motion.div
              className="mt-3 text-[oklch(0.55_0.25_25)]"
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
            >
              <p className="text-xl">
                {answerState === "timeout"
                  ? "⏰ Time's up!"
                  : "Keep trying! 💪"}
              </p>
              <div className="flex items-center justify-center gap-2 mt-1">
                <span className="font-display text-lg">Answer:</span>
                {currentQ.isSimplify ? (
                  <FractionDisplay value={currentQ.answer} size="large" />
                ) : (
                  <span className="font-display text-xl">
                    {currentQ.answer}
                  </span>
                )}
              </div>
            </motion.div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Answer Choices */}
      <div className="grid grid-cols-2 gap-4 w-full">
        {currentQ.choices.map((choice, i) => {
          const isSelected = selectedChoice === choice;
          const isCorrectChoice = choice === currentQ.answer;
          const isWrongSelected = isSelected && answerState === "wrong";
          const shouldHighlightCorrect =
            answerState !== "idle" && isCorrectChoice;

          let overrideBg = "";
          if (shouldHighlightCorrect)
            overrideBg =
              "!bg-[oklch(0.82_0.2_145)] !border-[oklch(0.55_0.28_145)]";
          if (isWrongSelected)
            overrideBg =
              "!bg-[oklch(0.82_0.18_25)] !border-[oklch(0.55_0.25_25)]";

          const cc = choiceColors[i % 4];

          return (
            <motion.button
              key={`${questionIndex}-${choice}`}
              data-ocid={`quiz.item.${i + 1}`}
              className={`
                relative py-5 rounded-2xl border-4 font-display text-2xl text-foreground
                transition-all duration-100 cursor-pointer flex items-center justify-center
                ${cc.base} ${cc.border} ${cc.shadow}
                ${answerState === "idle" ? "hover:translate-y-[2px] hover:shadow-[0_3px_0] active:translate-y-[5px] active:shadow-none" : ""}
                ${overrideBg}
                ${answerState !== "idle" ? "cursor-default" : ""}
              `}
              onClick={() => handleAnswer(choice)}
              whileTap={answerState === "idle" ? { scale: 0.95 } : {}}
              animate={
                isSelected && answerState === "correct"
                  ? { scale: [1, 1.15, 1], transition: { duration: 0.35 } }
                  : isWrongSelected
                    ? {
                        x: [0, -8, 8, -6, 6, 0],
                        transition: { duration: 0.4 },
                      }
                    : {}
              }
              disabled={answerState !== "idle"}
            >
              {currentQ.isSimplify ? (
                <FractionDisplay value={choice} size="large" />
              ) : (
                choice
              )}
            </motion.button>
          );
        })}
      </div>
    </motion.div>
  );
}

// ─── End Screen ───────────────────────────────────────────────────────────────

function EndScreen({
  result,
  bestScore,
  onPlayAgain,
  onChangeLevel,
}: {
  result: GameResult;
  bestScore: number | null;
  onPlayAgain: () => void;
  onChangeLevel: () => void;
}) {
  const stars = result.score <= 5 ? 1 : result.score <= 8 ? 2 : 3;
  const mins = Math.floor(result.totalTime / 60);
  const secs = result.totalTime % 60;
  const timeStr = mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;

  const allMessages = [
    ["Keep practicing! You'll get it! 💪", "Don't give up! Try again! 🌟"],
    ["Good effort! Almost there! 🎯", "Great job! Keep going! 🚀"],
    ["Amazing! You're a math star! 🌟", "Incredible! Perfect score! 🏆"],
  ];
  const msg = allMessages[stars - 1][0];

  return (
    <motion.div
      className="flex flex-col items-center gap-6 px-4 py-8 w-full max-w-lg mx-auto text-center"
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ type: "spring", stiffness: 200 }}
    >
      {/* Header */}
      <motion.div
        initial={{ y: -30, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.2 }}
      >
        <div className="text-5xl mb-2">
          {stars === 3 ? "🏆" : stars === 2 ? "🎉" : "📚"}
        </div>
        <h2
          className="font-display text-4xl"
          style={{
            background:
              "linear-gradient(90deg, oklch(0.6 0.28 25), oklch(0.58 0.28 290))",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            backgroundClip: "text",
          }}
        >
          {stars === 3
            ? "Outstanding!"
            : stars === 2
              ? "Well Done!"
              : "Nice Try!"}
        </h2>
      </motion.div>

      {/* Stars */}
      <StarRating stars={stars} />

      {/* Score card */}
      <motion.div
        className="bg-white/80 backdrop-blur rounded-3xl border-4 border-white shadow-xl p-6 w-full"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5 }}
      >
        <p
          className="font-display text-5xl mb-1"
          style={{ color: "oklch(0.55 0.28 290)" }}
        >
          {result.score} / {TOTAL_QUESTIONS}
        </p>
        <p className="font-body text-foreground/70 mb-4">{msg}</p>

        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="bg-[oklch(0.93_0.06_200)] rounded-xl p-3">
            <p className="font-body text-foreground/60 text-xs uppercase tracking-wide">
              Time
            </p>
            <p className="font-display text-xl">{timeStr}</p>
          </div>
          <div className="bg-[oklch(0.93_0.06_60)] rounded-xl p-3">
            <p className="font-body text-foreground/60 text-xs uppercase tracking-wide">
              Level
            </p>
            <p className="font-display text-xl capitalize">
              {result.difficulty}
            </p>
          </div>
          {bestScore !== null && (
            <div className="col-span-2 bg-[oklch(0.93_0.06_290)] rounded-xl p-3">
              <p className="font-body text-foreground/60 text-xs uppercase tracking-wide">
                Best Score
              </p>
              <p className="font-display text-xl">{bestScore} / 10</p>
            </div>
          )}
        </div>
      </motion.div>

      {/* Action buttons */}
      <div className="flex flex-col gap-3 w-full max-w-xs">
        <motion.button
          data-ocid="end.primary_button"
          className="
            py-4 rounded-3xl font-display text-xl text-white
            bg-[oklch(0.58_0.26_290)] border-b-[6px] border-[oklch(0.45_0.26_290)]
            hover:border-b-[3px] hover:translate-y-[3px] transition-all duration-100
            shadow-lg
          "
          onClick={onPlayAgain}
          whileTap={{ scale: 0.96 }}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.7 }}
        >
          🎮 Play Again
        </motion.button>
        <motion.button
          data-ocid="end.secondary_button"
          className="
            py-4 rounded-3xl font-display text-xl
            bg-white/70 border-4 border-[oklch(0.7_0.1_285)]
            hover:bg-white transition-all duration-100 shadow
          "
          onClick={onChangeLevel}
          whileTap={{ scale: 0.96 }}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.8 }}
        >
          🎯 Change Level
        </motion.button>
      </div>
    </motion.div>
  );
}

// ─── Main Game Component ──────────────────────────────────────────────────────

export default function MathGame() {
  const [screen, setScreen] = useState<GameScreen>("home");
  const [difficulty, setDifficulty] = useState<DifficultyKey>("easy");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [result, setResult] = useState<GameResult | null>(null);

  const { data: allBestScores = [] } = useGetAllBestScores();
  const { mutate: saveScore } = useSaveScore();

  const bestScoreMap: Record<DifficultyKey, number | null> = {
    easy: null,
    medium: null,
    hard: null,
  };
  for (const entry of allBestScores) {
    const key = entry.difficulty as DifficultyKey;
    if (key in bestScoreMap) {
      bestScoreMap[key] = Number(entry.score);
    }
  }

  const handleStart = (diff: DifficultyKey) => {
    setDifficulty(diff);
    setQuestions(generateRound(diff));
    setScreen("quiz");
  };

  const handleComplete = (score: number, time: number) => {
    const res: GameResult = { score, totalTime: time, difficulty };
    setResult(res);
    saveScore({ difficulty, score, timeSeconds: time });
    setScreen("end");
  };

  const handlePlayAgain = () => {
    setQuestions(generateRound(difficulty));
    setScreen("quiz");
  };

  const handleChangeLevel = () => {
    setScreen("home");
  };

  const currentBest = result ? bestScoreMap[result.difficulty] : null;

  return (
    <div className="game-bg min-h-screen relative">
      <div
        className="fixed inset-0 z-0 opacity-[0.06] pointer-events-none"
        style={{
          backgroundImage:
            "url('/assets/generated/math-bg-pattern-transparent.dim_800x800.png')",
          backgroundSize: "400px 400px",
          backgroundRepeat: "repeat",
        }}
      />
      <FloatingParticles />

      <div className="relative z-10 min-h-screen flex flex-col items-center justify-center py-4">
        <AnimatePresence mode="wait">
          {screen === "home" && (
            <HomeScreen
              key="home"
              onStart={handleStart}
              bestScores={bestScoreMap}
            />
          )}
          {screen === "quiz" && (
            <QuizScreen
              key="quiz"
              questions={questions}
              difficulty={difficulty}
              onComplete={handleComplete}
            />
          )}
          {screen === "end" && result && (
            <EndScreen
              key="end"
              result={result}
              bestScore={currentBest}
              onPlayAgain={handlePlayAgain}
              onChangeLevel={handleChangeLevel}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
