// RM-10 (Q-59): rules for collecting words from participants — pure, shared by the server
// actions and the client forms. Each participant proposes 3–5 words (letters only, 3–15 letters
// once normalized); the admin approves or rejects each distinct word; approved words become the
// grid. Authors are visible to the admin only.

import { validateWord } from "./normalize";
import { RECOMMENDED_MAX_DENSITY } from "./generate";
import type { WordSearchLanguage } from "@/db/schema/wordsearch";

/** Default words per participant (RM-10b: each puzzle stores its own min/max). */
export const COLLECT_MIN_PER_USER = 3;
export const COLLECT_MAX_PER_USER = 5;
/** Bounds the admin may choose for a puzzle's min/max (matches the DB CHECK). */
export const COLLECT_LIMIT_FLOOR = 1;
export const COLLECT_LIMIT_CEIL = 10;

export type CollectLimits = { min: number; max: number };
export const DEFAULT_COLLECT_LIMITS: CollectLimits = { min: COLLECT_MIN_PER_USER, max: COLLECT_MAX_PER_USER };
export const COLLECT_MIN_LETTERS = 3;
export const COLLECT_MAX_LETTERS = 15;
/** Word bank category the approved words are saved under. */
export const COLLECTED_WORDS_CATEGORY = "Оролцогчдын үг";
/** Smallest grid that still makes a puzzle (matches the form's 5–30 bounds). */
export const GRID_MIN = 5;
export const GRID_MAX = 30;
/** A grid needs at least this many words to be worth playing. */
export const COLLECT_MIN_TOTAL_WORDS = 3;

export type CollectedWord = { raw: string; normalized: string };

/** "3–5" or, when min = max, just "4". */
export function collectWordsLabel(min: number, max: number): string {
  return min === max ? String(min) : `${min}–${max}`;
}

export type CollectValidation =
  | { ok: true; words: CollectedWord[] }
  | { ok: false; error: string; index?: number };

/** Validates one participant's list: min–max words (the puzzle's limits), each valid for the
 *  language and 3–15 letters, no repeats (compared after normalizing, so "Нар" and "НАР" are the
 *  same word). */
export function validateCollectedWords(
  raw: readonly string[],
  language: WordSearchLanguage,
  limits: CollectLimits = DEFAULT_COLLECT_LIMITS,
): CollectValidation {
  const entries = raw.map((w) => w.trim()).filter(Boolean);
  if (entries.length < limits.min) {
    return { ok: false, error: `Хамгийн багадаа ${limits.min} үг оруулна уу.` };
  }
  if (entries.length > limits.max) {
    return { ok: false, error: `Хамгийн ихдээ ${limits.max} үг оруулна.` };
  }
  const seen = new Set<string>();
  const words: CollectedWord[] = [];
  for (let i = 0; i < entries.length; i++) {
    const res = validateWord(entries[i], language);
    if (!res.ok) return { ok: false, error: `«${entries[i]}»: ${res.reason}`, index: i };
    const n = res.normalized;
    if (n.length < COLLECT_MIN_LETTERS || n.length > COLLECT_MAX_LETTERS) {
      return {
        ok: false,
        error: `«${entries[i]}»: үг ${COLLECT_MIN_LETTERS}–${COLLECT_MAX_LETTERS} үсэгтэй байна.`,
        index: i,
      };
    }
    if (seen.has(n)) return { ok: false, error: `«${entries[i]}» давхардсан байна.`, index: i };
    seen.add(n);
    words.push({ raw: entries[i], normalized: n });
  }
  return { ok: true, words };
}

/** Square grid suggested for a word list: big enough for the longest word and for the letters
 *  at the generator's safe density (~75%), clamped to the form's 5–30 range. */
export function suggestGridSize(words: readonly string[]): { rows: number; cols: number } {
  if (words.length === 0) return { rows: GRID_MIN, cols: GRID_MIN };
  const longest = Math.max(...words.map((w) => w.length));
  const letters = words.reduce((sum, w) => sum + w.length, 0);
  const byDensity = Math.ceil(Math.sqrt(letters / RECOMMENDED_MAX_DENSITY));
  const side = Math.min(GRID_MAX, Math.max(GRID_MIN, longest, byDensity));
  return { rows: side, cols: side };
}

export type SubmissionRow = {
  wordNormalized: string;
  word: string;
  status: string;
  userName: string;
};

export type SubmissionGroup = {
  wordNormalized: string;
  /** The first spelling submitted, as shown to the admin. */
  word: string;
  count: number;
  /** pending until the admin decides; approve/reject apply to every row of the word. */
  status: "pending" | "approved" | "rejected";
  authors: string[];
};

/** Groups the admin view by normalized word (same word from several people = one row). A word is
 *  approved/rejected as a whole; mixed rows (a late duplicate after a decision) show as pending. */
export function groupSubmissions(rows: readonly SubmissionRow[]): SubmissionGroup[] {
  const byWord = new Map<string, SubmissionGroup & { statuses: Set<string> }>();
  for (const r of rows) {
    const g = byWord.get(r.wordNormalized);
    if (g) {
      g.count++;
      g.authors.push(r.userName);
      g.statuses.add(r.status);
    } else {
      byWord.set(r.wordNormalized, {
        wordNormalized: r.wordNormalized, word: r.word, count: 1, status: "pending",
        authors: [r.userName], statuses: new Set([r.status]),
      });
    }
  }
  return [...byWord.values()]
    .map(({ statuses, ...g }) => ({
      ...g,
      status: (statuses.size === 1 ? [...statuses][0] : "pending") as SubmissionGroup["status"],
    }))
    .sort((a, b) => b.count - a.count || a.wordNormalized.localeCompare(b.wordNormalized));
}

// ── Collection roster (who has sent words) ──────────────────────────

export type RosterStatus = "done" | "partial" | "none";
export const ROSTER_STATUS_LABEL: Record<RosterStatus, string> = { done: "Бүрэн", partial: "Дутуу", none: "Илгээгээгүй" };

/** done = at least the puzzle's minimum; partial = some but fewer; none = nothing sent yet. */
export function rosterStatus(submitted: number, minWords: number): RosterStatus {
  if (submitted <= 0) return "none";
  return submitted >= minWords ? "done" : "partial";
}

/** A reminder may be sent at most once per this many minutes per puzzle. */
export const COLLECT_REMIND_COOLDOWN_MIN = 10;

const ROSTER_RANK: Record<RosterStatus, number> = { done: 0, partial: 1, none: 2 };

/** Roster order: Бүрэн → Дутуу → Илгээгээгүй, by name within each group. */
export function compareRoster(a: { status: RosterStatus; name: string }, b: { status: RosterStatus; name: string }): number {
  return ROSTER_RANK[a.status] - ROSTER_RANK[b.status] || a.name.localeCompare(b.name, "mn");
}

/** True while a person reminded at `last` may not be reminded again (per person, COLLECT_REMIND_COOLDOWN_MIN). */
export function remindCoolingDown(last: Date | string | null | undefined, now: number): boolean {
  return !!last && now - new Date(last).getTime() < COLLECT_REMIND_COOLDOWN_MIN * 60_000;
}

/** Who a reminder may go to: active, not done, not the sender, and not reminded within the cooldown. */
export function remindEligible(
  entries: { userId: string; status: RosterStatus; isActive: boolean }[],
  lastByUser: Map<string, Date>,
  actorId: string,
  now: number,
): string[] {
  return entries
    .filter((e) => e.isActive && e.status !== "done" && e.userId !== actorId && !remindCoolingDown(lastByUser.get(e.userId), now))
    .map((e) => e.userId);
}
