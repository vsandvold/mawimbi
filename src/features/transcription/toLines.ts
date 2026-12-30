import type { TranscriptionSegment, TranscriptionWord } from './types';

/** A line ends here, even if Whisper goes on. */
const LONG_PAUSE_S = 1;

/** As Whisper gives them: a word has a space in front, a piece of one has not. */
export type Chunk = { text: string; timestamp: [number, number | null] };

/**
 * Whisper tells the words with their times and the lines apart from each
 * other. This puts the words into the lines, which follow what is sung better
 * than pauses do: singers hold the last word until the next line.
 */
export function toLines(
  lineTexts: readonly string[],
  chunks: readonly Chunk[],
): TranscriptionSegment[] {
  const words = joinPieces(chunks);
  const lines: TranscriptionWord[][] = [];
  let next = 0;
  for (const [i, text] of lineTexts.entries()) {
    const isLast = i === lineTexts.length - 1;
    const length = countLetters(text);
    const line: TranscriptionWord[] = [];
    let found = 0;
    while (next < words.length && (isLast || found < length)) {
      found += countLetters(words[next].text);
      line.push(words[next]);
      next++;
    }
    lines.push(line);
  }
  return lines
    .map((line) => line.filter(isSung))
    .flatMap(splitAtPauses)
    .map(toSegment);
}

/** "'aime" belongs to the "j" before it, and "-tu" to "es". */
function joinPieces(chunks: readonly Chunk[]): TranscriptionWord[] {
  const words: TranscriptionWord[] = [];
  for (const { text, timestamp } of chunks) {
    const [start, end] = timestamp;
    const last = words.at(-1);
    if (last && /^\p{P}/u.test(text)) {
      last.text += text.trim();
      last.end = end ?? last.end;
    } else {
      words.push({ text: text.trim(), start, end: end ?? start });
    }
  }
  return words;
}

function countLetters(text: string): number {
  return text.replace(/\s/g, '').length;
}

/** Not "...", "♪" or "[Music]". */
function isSung({ text }: TranscriptionWord): boolean {
  return /[\p{L}\p{N}]/u.test(text) && !/^\[.*\]$/.test(text);
}

function splitAtPauses(line: TranscriptionWord[]): TranscriptionWord[][] {
  const lines: TranscriptionWord[][] = [];
  for (const [i, word] of line.entries()) {
    const goesOn = i > 0 && word.start - line[i - 1].end < LONG_PAUSE_S;
    if (goesOn) lines.at(-1)!.push(word);
    else lines.push([word]);
  }
  return lines;
}

function toSegment(words: TranscriptionWord[]): TranscriptionSegment {
  return {
    text: words.map(({ text }) => text).join(' '),
    start: words[0].start,
    end: words[words.length - 1].end,
    words,
  };
}
