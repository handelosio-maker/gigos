/**
 * GigOS Pro keys: `gk_` + 32 base62 characters, drawn without bias from a
 * cryptographic source. The same pattern the app checks (`KEY_RE`).
 */

import { KEY_RE } from "../license";

export { KEY_RE };

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const KEY_LENGTH = 32;
// Bytes at or above 248 (= 4 × 62) are skipped so every character is equally likely.
const UNBIASED_LIMIT = 248;

export function newKey(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  let out = "";
  while (out.length < KEY_LENGTH) {
    for (const byte of random(KEY_LENGTH)) {
      if (byte < UNBIASED_LIMIT && out.length < KEY_LENGTH) out += ALPHABET[byte % ALPHABET.length];
    }
  }
  return `gk_${out}`;
}
