/**
 * Automatic vulgar-language / trash-talk moderation service.
 *
 * Add more lowercase banned terms to the arrays below as needed.
 */

// Primary banned terms (checked first)
const PRIMARY_BANNED_WORDS: readonly string[] = [
  'bhanchod',
  'kutta',
  'dalla',
  'beghairat',
];

// Additional English and Roman Urdu trash-talk / vulgar terms.
// Add more words here later:
const ADDITIONAL_BANNED_WORDS: readonly string[] = [
  'madarchod',
  'harami',
  'chutiya',
  'kanjar',
  'bakwas',
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'motherfucker',
  'dick',
  'pussy',
  'cunt',
  // Add more banned words here...
];

const ALL_BANNED_WORDS: readonly string[] = [
  ...PRIMARY_BANNED_WORDS,
  ...ADDITIONAL_BANNED_WORDS,
];

function applyLeetspeakMap(input: string): string {
  return input
    .toLowerCase()
    .replace(/[!1|]/g, 'i')
    .replace(/[@4]/g, 'a')
    .replace(/3/g, 'e')
    .replace(/0/g, 'o')
    .replace(/[$5]/g, 's')
    .replace(/7/g, 't')
    .replace(/8/g, 'b');
}

function collapseRepeats(word: string): string {
  return word.replace(/(.)\1+/g, '$1');
}

function toPhoneticSkeleton(word: string): string {
  return collapseRepeats(
    word
      .replace(/bh/g, 'b')
      .replace(/ph/g, 'f')
      .replace(/gh/g, 'g')
      .replace(/kh/g, 'k')
      .replace(/dh/g, 'd')
      .replace(/th/g, 't')
      .replace(/ai/g, 'e')
      .replace(/ei/g, 'e')
      .replace(/ee/g, 'i')
      .replace(/oo/g, 'u')
      .replace(/aa/g, 'a')
      .replace(/y/g, 'i')
      .replace(/w/g, 'v')
      .replace(/q/g, 'k')
      .replace(/z/g, 's'),
  );
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);

  for (let i = 1; i <= m; i++) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j]!;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + cost);
      prev = temp;
    }
  }

  return dp[n]!;
}

interface PreparedBannedWord {
  raw: string;
  collapsed: string;
  phonetic: string;
  maxEditDistance: number;
}

const PREPARED_BANNED_WORDS: PreparedBannedWord[] = ALL_BANNED_WORDS.map((raw) => {
  const collapsed = collapseRepeats(raw);
  const phonetic = toPhoneticSkeleton(raw);
  // Short words (<= 4 collapsed chars, e.g. "dalla" -> "dala", "kutta" -> "kuta")
  // use exact normalized/collapsed matching only so benign words like "data" never false-positive.
  const maxEditDistance =
    collapsed.length >= 8 ? 2 : collapsed.length >= 6 ? 1 : 0;

  return { raw, collapsed, phonetic, maxEditDistance };
});

// Explicit benign allowlist guard for extra safety on common words
const SAFE_WORDS = new Set([
  'hello',
  'better',
  'data',
  'call',
  'class',
  'pass',
  'good',
  'sheet',
  'shirt',
  'push',
  'button',
  'asset',
  'assistant',
  'compass',
  'mass',
  'grass',
  'bass',
]);

export interface ModerationResult {
  isVulgar: boolean;
  matchedWord: string | null;
  matchedToken: string | null;
}

export function normalizeForModeration(content: string): string[] {
  const leet = applyLeetspeakMap(content);
  // Remove punctuation inside words (e.g., "k.u.t.t.a" -> "kutta"), split on whitespace/separators
  const tokens = leet
    .split(/[\s\-_]+/)
    .map((token) => token.replace(/[^a-z]/g, ''))
    .filter((token) => token.length > 0);

  return tokens;
}

export function detectVulgarLanguage(content: string): ModerationResult {
  const tokens = normalizeForModeration(content);
  if (tokens.length === 0) {
    return { isVulgar: false, matchedWord: null, matchedToken: null };
  }

  for (const token of tokens) {
    if (SAFE_WORDS.has(token)) {
      continue;
    }

    const collapsedToken = collapseRepeats(token);
    if (SAFE_WORDS.has(collapsedToken)) {
      continue;
    }

    const phoneticToken = toPhoneticSkeleton(token);

    for (const entry of PREPARED_BANNED_WORDS) {
      // 1. Exact whole-word match (after leetspeak & punctuation stripping)
      if (token === entry.raw || collapsedToken === entry.collapsed) {
        return { isVulgar: true, matchedWord: entry.raw, matchedToken: token };
      }

      // 2. Phonetic exact match (handles "bh"->"b", "gh"->"g", "ei"/"ai"->"e", etc.)
      if (entry.phonetic.length >= 4 && phoneticToken === entry.phonetic) {
        return { isVulgar: true, matchedWord: entry.raw, matchedToken: token };
      }

      // 3. Fuzzy Levenshtein match for longer words & typo variants like "baggerat" / "bhenchod"
      if (entry.maxEditDistance > 0) {
        const lenDiff = Math.abs(collapsedToken.length - entry.collapsed.length);
        if (lenDiff <= entry.maxEditDistance) {
          const rawDist = levenshteinDistance(collapsedToken, entry.collapsed);
          if (rawDist <= entry.maxEditDistance) {
            return { isVulgar: true, matchedWord: entry.raw, matchedToken: token };
          }

          const phonDist = levenshteinDistance(phoneticToken, entry.phonetic);
          if (phonDist <= entry.maxEditDistance) {
            return { isVulgar: true, matchedWord: entry.raw, matchedToken: token };
          }
        }
      }
    }
  }

  return { isVulgar: false, matchedWord: null, matchedToken: null };
}
