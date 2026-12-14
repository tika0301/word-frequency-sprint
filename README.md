# Fastest Top-10 Word Frequency Sprint in Node

[![make.fun · u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/tika0301/word-frequency-sprint/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/tika0301/word-frequency-sprint/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Entry for the make.fun bounty "Fastest Top-10 Word Frequency Sprint in Node".
The program reads the single `.in` file in the input directory and writes the
10 most frequent words (runs of lowercase `a-z`, separated by whitespace) to
the matching `.out` file, one `word count` line each: count descending, ties
broken by ascending byte (lexicographic) order. Fewer than 10 distinct words
means all of them are written. Node.js standard library only, no network.

## Approach

Speed comes from never materializing per-word strings while counting:

- **One pass over the raw `Buffer`.** Words are scanned byte by byte
  (anything `<= 32` is a separator) and hashed on the fly with a djb2-style
  mix plus a finalizer so the low bits used for slot selection are well
  distributed even for short words sharing a prefix.
- **Custom open-addressing hash table** (linear probing) backed by typed
  arrays: first-occurrence offset, length, count, and finalized hash per
  slot, plus a list of occupied slots. Capacity is a power of two sized from
  the input length and doubled if the load factor passes 0.7, so probing
  stays short without over-allocating on smaller inputs.
- **Exact matching.** A slot is only the same word when length and hash match
  *and* every byte matches (native `Buffer.compare` for very long words), so
  hash collisions are distinguished correctly, `constructor` is just a word,
  3000-letter words work, and counts are 32-bit (well past 65535).
- **Top 10 without sorting.** Only occupied slots are scanned, and only
  candidates that beat the current 10th entry (higher count, or equal count
  and lexicographically smaller, prefix-first) are inserted into fixed
  typed arrays. Tie-heavy inputs — tens of thousands of distinct words
  sharing one count — cost one cheap comparison per distinct word in the
  common case, and the 10 lexicographically smallest of the tied words win.

## Run

```sh
MAKEFUN_INPUT_DIR=/input MAKEFUN_OUTPUT_DIR=/output node main.ts
```

`MAKEFUN_INPUT_DIR` defaults to `/input` and `MAKEFUN_OUTPUT_DIR` to
`/output`. The output directory is created if needed, and the answer is
written to `<id>.out` where `<id>` is the input file name without `.in`.

## Verification and benchmark

All four public examples from the bounty kit (`ex1-brief`, `ex2-edges`,
`ex3-few`, `p1-practice`) reproduce the reference `.out` files exactly.
A 40-case fuzz run against a naive counter also passes, covering empty and
separator-only input, no trailing separator, `constructor`, counts above
65535 (up to 131074), 3000-letter words, a real djb2 hash-collision pair
counted separately, prefix ties (`a` / `ab` / `abc`), random small-alphabet
inputs with mixed separators, and tie-heavy inputs with thousands of
distinct words at the same count in shuffled and reverse-lexicographic
order.

In-process benchmark on the kit's `p1-practice.in` (~1.37 MB, 20,001 distinct
words), 40 interleaved runs each, file I/O excluded:

| implementation | ms/run |
| --- | ---: |
| baseline: `latin1` decode + `split(/\s+/)` + `Map` + best-ten | 57.41 |
| this entry: byte scan + typed-array hash table | 12.70 |

That is roughly **4.5x faster** than the straightforward `Map` baseline on
the practice input; the same comparison on synthetic ~3.2 MB / ~85k-distinct
and tie-heavy inputs gave 29.88 ms vs 149.94 ms and 10.36 ms vs 39.15 ms.
(End-to-end process timing on the development VM is dominated by Node
startup noise, so the in-process numbers above are the meaningful ones.)

## License

MIT — see [LICENSE](LICENSE).
