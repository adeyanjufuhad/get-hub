/**
 * Turns a worked example's (or practice question's) written answer into a 4-option MCQ.
 *
 * Distractors are made by changing the numbers in the correct answer the way students
 * actually slip: a factor of 2, a misplaced decimal, a half, a wrong multiple. Each number
 * gets a different change, so a fraction like 3/4 never turns into an equal 6/8. Exponents,
 * subscripts and labels are never touched, and the options are seeded from the question,
 * so every student sees the same choices in the same order.
 *
 * Proofs ("Proved.") and answers with no numbers return null: wrong options for those
 * would have to be invented, so they keep the reveal-the-working format.
 */

export interface AnswerOptions {
  options: string[];
  correctIndex: number;
}

interface NumberSlot {
  start: number;
  end: number;
  value: number;
  decimals: number;
  thousands: boolean;
}

const NUMBER = /\d{1,3}(?:\{,\}\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g;
const PROOF = /\b(proved|proven|shown|hence shown|identity holds|q\.?e\.?d)\b/i;
const FACTORS = [2, 0.5, 1.5, 10, 0.8, 0.25, 1.25, 4, 0.1, 3];
const ZERO_ALTERNATIVES = [1, 2, 0.5, 3];

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRandom(seed: number): () => number {
  let a = seed || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i] as T;
    out[i] = out[j] as T;
    out[j] = tmp;
  }
  return out;
}

/** Marks every character that sits in an exponent or subscript (x^2, M_{11}, e^{-0.5t}). */
function scriptMask(text: string): boolean[] {
  const mask = new Array<boolean>(text.length).fill(false);
  const stack: boolean[] = [];
  let pendingScript = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const inScript = stack.length > 0 && stack[stack.length - 1] === true;
    if (ch === "^" || ch === "_") {
      pendingScript = true;
      mask[i] = true;
      continue;
    }
    if (ch === "{") {
      stack.push(pendingScript || inScript);
      pendingScript = false;
      mask[i] = inScript;
      continue;
    }
    if (ch === "}") {
      mask[i] = inScript;
      stack.pop();
      continue;
    }
    if (pendingScript) {
      // A bare single-token script: x^2 or a_1 (a whole \command counts as one token).
      mask[i] = true;
      if (ch === "\\") {
        let j = i + 1;
        while (j < text.length && /[a-zA-Z]/.test(text[j] as string)) mask[j++] = true;
        i = j - 1;
      }
      pendingScript = false;
      continue;
    }
    mask[i] = inScript;
  }
  return mask;
}

function findNumbers(text: string): NumberSlot[] {
  const mask = scriptMask(text);
  const slots: NumberSlot[] = [];
  for (const m of text.matchAll(NUMBER)) {
    const start = m.index ?? 0;
    const raw = m[0];
    const end = start + raw.length;
    const before = text[start - 1] ?? "";
    if (mask[start]) continue;
    // Part of a name like h3 or M11, or the tail of a \command: leave it alone.
    if (/[A-Za-z\\]/.test(before)) continue;
    const clean = raw.replace(/\{,\}/g, "");
    const value = Number(clean);
    if (!Number.isFinite(value)) continue;
    const dot = clean.indexOf(".");
    slots.push({
      start,
      end,
      value,
      decimals: dot === -1 ? 0 : clean.length - dot - 1,
      thousands: raw.includes("{,}"),
    });
  }
  return slots;
}

function formatNumber(value: number, decimals: number, thousands: boolean): string {
  let s = Math.abs(value).toFixed(decimals);
  if (thousands) {
    const [int, frac] = s.split(".");
    s = (int ?? "").replace(/\B(?=(\d{3})+(?!\d))/g, "{,}") + (frac ? `.${frac}` : "");
  }
  return s;
}

function changeNumber(slot: NumberSlot, variant: number): string {
  let next: number;
  if (slot.value === 0) {
    next = ZERO_ALTERNATIVES[variant % ZERO_ALTERNATIVES.length] as number;
  } else {
    next = slot.value * (FACTORS[variant % FACTORS.length] as number);
  }
  let decimals = slot.decimals;
  // Keep whole numbers whole unless rounding would undo the change (e.g. 1 x 0.5).
  if (decimals === 0 && Math.round(next) === slot.value) decimals = 1;
  let out = formatNumber(next, decimals, slot.thousands);
  if (Number(out.replace(/\{,\}/g, "")) === slot.value) {
    out = formatNumber(slot.value + variant + 1, slot.decimals, slot.thousands);
  }
  return out;
}

export function buildAnswerOptions(answer: string | undefined, seed: string): AnswerOptions | null {
  if (!answer || PROOF.test(answer)) return null;
  const slots = findNumbers(answer);
  if (slots.length === 0) return null;

  const rand = seededRandom(hashString(seed + "\u0000" + answer));
  const order = shuffle(
    FACTORS.map((_, i) => i),
    rand
  );

  const distractors: string[] = [];
  for (let attempt = 0; attempt < 24 && distractors.length < 3; attempt++) {
    let text = "";
    let cursor = 0;
    slots.forEach((slot, j) => {
      // A different change for every number in the answer.
      const variant = order[(attempt + j * 3) % order.length] as number;
      text += answer.slice(cursor, slot.start) + changeNumber(slot, variant);
      cursor = slot.end;
    });
    text += answer.slice(cursor);
    if (text !== answer && !distractors.includes(text)) distractors.push(text);
  }
  if (distractors.length < 3) return null;

  const options = shuffle([answer, ...distractors], rand);
  return { options, correctIndex: options.indexOf(answer) };
}
