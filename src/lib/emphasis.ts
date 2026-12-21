/**
 * Splits a headline so its last word can be set in italic, the way the
 * logo sets "ro" in Fjellro: "Der fjellet blir stille" → before
 * "Der fjellet blir ", word "stille", after "". Trailing punctuation stays
 * upright. A one-word or empty text gives the whole text as `word`.
 */
export function splitLastWord(text: string): { before: string; word: string; after: string } {
  const m = /^([\s\S]*\s)?(\S+?)([.!?…:]*)\s*$/.exec(text);
  if (!m) return { before: "", word: text, after: "" };
  return { before: m[1] || "", word: m[2], after: m[3] };
}
