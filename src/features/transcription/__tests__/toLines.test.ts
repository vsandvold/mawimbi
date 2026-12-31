import { toLines, type Chunk } from '../toLines';

/** One word a second, each half a second long. */
const say = (...texts: string[]): Chunk[] =>
  texts.map((text, i) => ({ text, timestamp: [i, i + 0.5] }));

const getTexts = (lines: { text: string }[]) => lines.map(({ text }) => text);

it('puts the words into the lines of Whisper', () => {
  const lines = toLines(
    [' We love love,', ' we want more'],
    say(' We', ' love', ' love,', ' we', ' want', ' more'),
  );
  expect(getTexts(lines)).toEqual(['We love love,', 'we want more']);
  expect(lines[1]).toMatchObject({ start: 3, end: 5.5 });
  expect(lines[1].words[0]).toEqual({ text: 'we', start: 3, end: 3.5 });
});

it('joins the pieces of a word', () => {
  const chunks = say(' J', "'aime,", ' es', '-tu');
  const [line] = toLines([" J'aime, es-tu"], chunks);
  expect(line.words).toEqual([
    { text: "J'aime,", start: 0, end: 1.5 },
    { text: 'es-tu', start: 2, end: 3.5 },
  ]);
});

it('leaves out what is not sung', () => {
  expect(toLines([' ...'], say('...'))).toEqual([]);
  expect(toLines([' [Music]'], say(' [Music]'))).toEqual([]);
  expect(getTexts(toLines([' ♪ Hey ♪'], say(' ♪', ' Hey', ' ♪')))).toEqual([
    'Hey',
  ]);
});

it('ends a line at a long pause', () => {
  const chunks: Chunk[] = [
    { text: ' One', timestamp: [0, 1] },
    { text: ' two', timestamp: [2.5, 3] },
  ];
  expect(getTexts(toLines([' One two'], chunks))).toEqual(['One', 'two']);
});

it('keeps all words when the texts do not fit together', () => {
  const chunks = say(' One', ' two', ' three');
  expect(getTexts(toLines([' One'], chunks))).toEqual(['One two three']);
});

it('takes a word without an end', () => {
  const chunks: Chunk[] = [{ text: ' Hey', timestamp: [2, null] }];
  expect(toLines([' Hey'], chunks)[0]).toMatchObject({ start: 2, end: 2 });
});
