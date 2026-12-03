// Rough, dependency-free token estimate used for the context meter and for mock usage numbers.
// Real usage numbers come back from the API in the `usage` event; this is only a pre-send estimate.

const CJK = /[぀-ヿ㐀-䶿一-鿿가-힯豈-﫿]/;

export function estimateTextTokens(text: string): number {
  if (!text) return 0;
  let cjk = 0;
  let ascii = 0;
  let other = 0;
  for (const ch of text) {
    if (CJK.test(ch)) cjk++;
    else if (ch.charCodeAt(0) < 128) ascii++;
    else other++;
  }
  // ~4 ASCII chars per token, ~1 token per CJK char, ~2 chars per token for other scripts.
  return Math.ceil(ascii / 4 + cjk + other / 2);
}

/**
 * Claude resizes images so the long edge is at most 1568px, then charges about
 * width * height / 750 tokens.
 */
export function estimateImageTokens(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 0;
  const scale = Math.min(1, 1568 / Math.max(width, height));
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  return Math.ceil((w * h) / 750);
}

/** Per-message overhead for role markers and formatting. */
export const MESSAGE_OVERHEAD_TOKENS = 4;
