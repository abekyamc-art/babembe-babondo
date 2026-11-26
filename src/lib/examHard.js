import { challengeQuestion } from '@/lib/challengeQuestions';
import { mathsPictureFor } from '@/lib/examImages';
import { shuffled } from '@/lib/examSeries';
import { buildHardMix } from '@/lib/examExtras';

/**
 * The hard papers.
 *
 * A student named here meets the hardest questions the examination holds in every episode of every
 * season: the proverbs and the phrases of the language, asked from their meaning back to their own
 * Kibembe form, and calculations of two steps on figures of two digits. Nothing else changes for them — their episodes,
 * their marks, their prizes and their standing stand exactly as they do for everyone else, and the
 * sliding number puzzle still ends the paper.
 */
const HARD_STUDENTS = ['iddiamisi05@gmail.com'];

/** The student the paper is being drawn for, read from the account as the examination is opened. */
let hardStudent = null;

export function setHardStudent(email) {
  hardStudent = String(email || '').trim().toLowerCase() || null;
}

/** Whether the person taking the paper now is one of the hard papers' own students. */
export function hardOnly() {
  return !!hardStudent && HARD_STUDENTS.includes(hardStudent);
}

/** How many questions of a hard paper stand before the number puzzle that ends every paper. */
const HARD_QUESTIONS = 19;

/** How many of them are the sayings of the language, the rest being calculations. */
const HARD_SAYINGS = 6;

/** The whole length of a hard paper: its questions and the number puzzle that ends it. */
export const HARD_PAPER = HARD_QUESTIONS + 1;

/**
 * One hard calculation: figures of two digits multiplied together, a sum of two figures multiplied, or a
 * product divided by one of its own figures — so every question carries two steps of working, and the
 * division always comes out whole. The figures move with the episode and with the place the question
 * stands in, so no two questions of one paper read alike, and an episode always draws its own paper again.
 */
function hardSum(seed, slot) {
  const a = ((seed + slot * 3) % 13) + 6;
  const b = ((seed + slot * 5) % 9) + 4;
  const c = ((seed + slot * 7) % 8) + 2;
  const d = ((seed + slot * 11) % 7) + 3;
  const kind = (seed + slot) % 4;

  // a product written against a figure it divides by exactly, so the division has no remainder
  const times = d * ((b % 5) + 2);

  const expression =
    kind === 0
      ? `${a} × ${b} + ${c}`
      : kind === 1
        ? `(${a} + ${b}) × ${c}`
        : kind === 2
          ? `${a} × ${b} − ${c}`
          : `${a} × ${times} ÷ ${d}`;
  const answer =
    kind === 0 ? a * b + c : kind === 1 ? (a + b) * c : kind === 2 ? a * b - c : a * (times / d);

  return challengeQuestion(
    `hard:calc:${seed}:${slot}`,
    'Hard calculation',
    'Calculate ',
    expression,
    ' = ?',
    answer,
    [answer + c, Math.max(1, answer - b)],
    `${expression} = ${answer}.`,
    mathsPictureFor((seed + slot) * 2)
  );
}

/**
 * One episode's hard paper: the sayings of the language and the calculations of two steps, in the
 * episode's own order, so the paper of one episode is never the paper of the one beside it.
 */
export function buildHardPaper(seasonNo, episode) {
  const seed = (seasonNo - 1) * 1000 + (episode - 1) * 10;
  const sayings = buildHardMix(HARD_SAYINGS, seed);
  const sums = Array.from({ length: HARD_QUESTIONS - sayings.length }, (_, slot) =>
    hardSum(seed, slot)
  );
  return shuffled([...sayings, ...sums]);
}