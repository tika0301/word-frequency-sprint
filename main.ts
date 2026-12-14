// Fastest Top-10 Word Frequency Sprint (Node, stdlib only).
//
// Reads the single .in file in MAKEFUN_INPUT_DIR (default /input) and writes
// the 10 most frequent words to MAKEFUN_OUTPUT_DIR/<id>.out (default /output).
// Words are runs of lowercase a-z; separators are whitespace. Output lines are
// "word count", count descending, ties broken by ascending byte order.
//
// Approach: one pass over the raw Buffer. Each word is hashed while it is
// scanned and looked up in a custom open-addressing hash table backed by
// typed arrays (first-occurrence start, length, count, hash). A slot only
// counts as the same word when length and hash match AND every byte matches,
// so hash collisions (and words like "constructor") are always handled
// exactly. No per-word strings are allocated during counting; the top 10 are
// selected by scanning only the occupied slots, never sorting all distinct
// words.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

const inName = readdirSync(inputDir).find((name) => name.endsWith(".in"));
if (!inName) {
  mkdirSync(outputDir, { recursive: true });
  process.exit(0);
}
const id = inName.slice(0, -3);
const buf = readFileSync(join(inputDir, inName));
const n = buf.length;

// ---- hash table -----------------------------------------------------------
// Capacity is a power of two sized from the input length (distinct words are
// far fewer than input bytes), and doubled if the load factor ever gets high.
let cap = 16384;
while (cap < n / 24) cap <<= 1;
let mask = cap - 1;
let starts = new Int32Array(cap); // offset of first occurrence in buf
let lens = new Int32Array(cap); // word length; 0 marks an empty slot
let counts = new Int32Array(cap); // occurrence count (can exceed 65535)
let hashes = new Int32Array(cap); // finalized hash, for fast rejection
let slots = new Int32Array(cap); // occupied slot indices, in insert order
let distinct = 0;

function grow() {
  const oldStarts = starts;
  const oldLens = lens;
  const oldCounts = counts;
  const oldHashes = hashes;
  const oldSlots = slots;
  cap <<= 1;
  mask = cap - 1;
  starts = new Int32Array(cap);
  lens = new Int32Array(cap);
  counts = new Int32Array(cap);
  hashes = new Int32Array(cap);
  slots = new Int32Array(cap);
  for (let k = 0; k < distinct; k++) {
    const old = oldSlots[k];
    const h = oldHashes[old];
    let idx = h & mask;
    while (lens[idx] !== 0) idx = (idx + 1) & mask;
    starts[idx] = oldStarts[old];
    lens[idx] = oldLens[old];
    counts[idx] = oldCounts[old];
    hashes[idx] = h;
    slots[k] = idx;
  }
}

// ---- single counting pass -------------------------------------------------
let i = 0;
while (i < n) {
  while (i < n && buf[i] <= 32) i++; // skip separators (space/tab/LF/CR)
  if (i >= n) break;
  const s = i;
  let h = 5381;
  while (i < n && buf[i] > 32) {
    h = ((h << 5) + h) ^ buf[i]; // djb2-style mixing while scanning
    i++;
  }
  const len = i - s;
  // Finalizer so the low bits (used for the slot index) are well mixed even
  // for short words that share a prefix.
  h ^= h >>> 16;
  h = Math.imul(h, 0x45d9f3b);
  h ^= h >>> 16;

  let idx = h & mask;
  for (;;) {
    const l = lens[idx];
    if (l === 0) {
      lens[idx] = len;
      starts[idx] = s;
      counts[idx] = 1;
      hashes[idx] = h;
      slots[distinct++] = idx;
      if (distinct > cap * 0.7) grow();
      break;
    }
    if (l === len && hashes[idx] === h) {
      const st = starts[idx];
      let eq: boolean;
      if (len > 48) {
        // Very long words (up to 3000 letters): native memcmp beats a JS loop.
        eq = buf.compare(buf, st, st + len, s, s + len) === 0;
      } else {
        eq = true;
        for (let j = 0; j < len; j++) {
          if (buf[st + j] !== buf[s + j]) {
            eq = false;
            break;
          }
        }
      }
      if (eq) {
        counts[idx]++;
        break;
      }
    }
    idx = (idx + 1) & mask; // linear probing
  }
}

// ---- top 10 ---------------------------------------------------------------
// Lexicographic byte comparison of two words inside buf; a word that is a
// prefix of the other sorts first.
function lexCmp(aS: number, aL: number, bS: number, bL: number): number {
  const m = aL < bL ? aL : bL;
  for (let j = 0; j < m; j++) {
    const d = buf[aS + j] - buf[bS + j];
    if (d !== 0) return d;
  }
  return aL - bL;
}

// Top 10 in fixed typed arrays (no per-candidate allocation), kept sorted
// count-desc then word-asc. Only candidates that beat the current 10th entry
// (higher count, or equal count and lexicographically smaller) are inserted,
// which keeps tie-heavy inputs (tens of thousands of words sharing one
// count) to one cheap comparison per distinct word in the common case.
const topC = new Int32Array(10);
const topS = new Int32Array(10);
const topL = new Int32Array(10);
let topN = 0;
for (let k = 0; k < distinct; k++) {
  const idx = slots[k];
  const c = counts[idx];
  if (topN === 10) {
    if (c < topC[9]) continue;
    if (c === topC[9] && lexCmp(starts[idx], lens[idx], topS[9], topL[9]) >= 0)
      continue;
  }
  let pos = topN < 10 ? topN : 9;
  while (pos > 0) {
    if (topC[pos - 1] > c) break;
    if (
      topC[pos - 1] === c &&
      lexCmp(topS[pos - 1], topL[pos - 1], starts[idx], lens[idx]) < 0
    )
      break;
    if (pos < 10) {
      topC[pos] = topC[pos - 1];
      topS[pos] = topS[pos - 1];
      topL[pos] = topL[pos - 1];
    }
    pos--;
  }
  topC[pos] = c;
  topS[pos] = starts[idx];
  topL[pos] = lens[idx];
  if (topN < 10) topN++;
}

let out = "";
for (let k = 0; k < topN; k++) {
  out += buf.toString("latin1", topS[k], topS[k] + topL[k]) + " " + topC[k] + "\n";
}

mkdirSync(outputDir, { recursive: true });
writeFileSync(join(outputDir, id + ".out"), out);
