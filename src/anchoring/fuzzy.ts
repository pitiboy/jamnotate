/** Approximate string matching helpers (no dependencies). */

export const MAX_PATTERN = 31;

export interface ApproxMatch {
  /** Index of the last matched character in the text. */
  end: number;
  errors: number;
}

/**
 * Bitap (shift-and, Wu–Manber) search for `pattern` (≤ 31 chars) in `text` with at most `maxErrors`
 * insertions, deletions or substitutions. Returns, per end position, the smallest error count found.
 */
export function bitapSearch(text: string, pattern: string, maxErrors: number): ApproxMatch[] {
  const m = pattern.length;
  if (m === 0 || m > MAX_PATTERN) throw new RangeError('pattern length must be 1..31');
  const k = Math.max(0, Math.min(maxErrors, m - 1));
  const masks = new Map<string, number>();
  for (let i = 0; i < m; i++) {
    const c = pattern[i] as string;
    masks.set(c, (masks.get(c) ?? 0) | (1 << i));
  }
  const matchBit = 1 << (m - 1);
  let R: number[] = [];
  for (let d = 0; d <= k; d++) R.push((1 << d) - 1);
  const out: ApproxMatch[] = [];
  for (let j = 0; j < text.length; j++) {
    const mask = masks.get(text[j] as string) ?? 0;
    const next: number[] = new Array<number>(k + 1);
    next[0] = ((R[0]! << 1) | 1) & mask;
    for (let d = 1; d <= k; d++) {
      const old = R[d - 1]!;
      next[d] = (((R[d]! << 1) | 1) & mask) | old | ((old << 1) | 1) | ((next[d - 1]! << 1) | 1);
    }
    R = next;
    for (let d = 0; d <= k; d++) {
      if ((R[d]! & matchBit) !== 0) {
        out.push({ end: j, errors: d });
        break;
      }
    }
  }
  return out;
}

/** The best matches (fewest errors), keeping one per neighbourhood of `spread` characters. */
export function bestMatches(matches: ApproxMatch[], limit: number, spread: number): ApproxMatch[] {
  const sorted = [...matches].sort((a, b) => a.errors - b.errors || a.end - b.end);
  const picked: ApproxMatch[] = [];
  for (const m of sorted) {
    if (picked.length >= limit) break;
    if (picked.some((p) => Math.abs(p.end - m.end) < spread)) continue;
    picked.push(m);
  }
  return picked;
}

/** Levenshtein distance (two-row DP). */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev = new Uint32Array(b.length + 1);
  let cur = new Uint32Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[b.length]!;
}

/** Similarity in [0, 1]: 1 - distance / longer length. */
export function similarity(a: string, b: string): number {
  const max = Math.max(a.length, b.length);
  return max === 0 ? 1 : 1 - levenshtein(a, b) / max;
}
