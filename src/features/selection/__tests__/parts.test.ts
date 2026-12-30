import { describe, expect, it } from 'vitest';
import {
  getNoteEnd,
  getNoteStart,
  placeNotes,
} from '../../arrange/placedNotes';
import { numberPhrases } from '../../notes/phrases';
import { type EventUnit } from '../../tracks/eventUnit';
import {
  chooseExtent,
  chooseMixExtent,
  withSettled,
  type Extent,
  findNearestPart,
  findPartAt,
  findSectionShift,
  getEvenBeats,
  getMixSections,
  getMixViews,
  getPhrases,
  getRest,
  getSections,
  getTrackParts,
  getTrackRest,
  getTrackViews,
  type Grid,
} from '../parts';

const BEAT_S = 0.5;
const SECONDS = 60;
const BEATS = Array.from({ length: 121 }, (_, i) => i * BEAT_S);
const ON_ONE: Grid = { beats: BEATS, shift: 0 };
const NO_BEAT: Grid = { beats: [], shift: 0 };

type Sounding = { start: number; end: number };

function place(sounding: Sounding[], pitches: number[] = [60]) {
  const phrases = numberPhrases(sounding);
  return placeNotes(
    sounding.map((note, i) => ({ ...note, pitches, phrase: phrases[i] })),
    [{ id: 'a', start: 0, offset: 0, length: SECONDS }],
    SECONDS,
    0,
  );
}

/** Phrases of three seconds: four notes, and a rest of a second. */
const MELODY = place(
  Array.from({ length: 80 }, (_, i) => {
    const start = Math.floor(i / 4) * 3 + (i % 4) * 0.5;
    return { start, end: start + 0.5 };
  }),
);
/** Strummed without a pause. */
const CHORDS = place(
  Array.from({ length: 120 }, (_, i) => ({
    start: i * 0.5,
    end: i * 0.5 + 0.49,
  })),
  [48, 52, 55],
);
/** With a bar in which they rest. */
const HITS = place(
  Array.from({ length: 240 }, (_, i) => ({
    start: i * 0.25,
    end: i * 0.25 + 0.1,
  })).filter(({ start }) => start < 8 || start >= 12),
  [],
);

const TRACKS = [
  ['notes', MELODY, 'note', ON_ONE],
  ['notes, moved by three beats', MELODY, 'note', { beats: BEATS, shift: 3 }],
  ['notes without a beat', MELODY, 'note', NO_BEAT],
  ['chords', CHORDS, 'chord', ON_ONE],
  ['chords without a beat', CHORDS, 'chord', NO_BEAT],
  ['hits', HITS, 'hit', ON_ONE],
  ['hits, moved by three beats', HITS, 'hit', { beats: BEATS, shift: 3 }],
  ['hits without a beat', HITS, 'hit', NO_BEAT],
] as const satisfies [string, typeof MELODY, EventUnit, Grid][];

describe.each(TRACKS)('the sections of %s', (_, notes, unit, grid) => {
  const phrases = getPhrases(notes, unit, grid);

  it.each([16, 32, 64])('of %s beats hold every note once', (size) => {
    const sections = getSections(phrases, grid, size);
    expect(sections.flatMap((section) => section.notes)).toEqual(notes);
  });

  it('never cut a phrase', () => {
    const sections = getSections(phrases, grid, 16);
    for (const phrase of phrases) {
      const holding = sections.filter((section) =>
        phrase.notes.some((note) => section.notes.includes(note)),
      );
      expect(holding).toHaveLength(1);
    }
  });

  it.each(['note', 'phrase', 'section'] as const)(
    'and its %ss are found again where the beam rests',
    (width) => {
      const extent = { width, beats: 16 };
      const parts = getTrackParts(notes, phrases, extent, grid);
      for (const part of parts) {
        const rest = getTrackRest(notes, part, width);
        const last = notes.findLast((note) => getNoteStart(note) <= rest)!;
        expect(part.notes).toContain(last);
      }
    },
  );
});

describe('phrases', () => {
  it('are those with a pause between them', () => {
    const phrases = getPhrases(MELODY, 'note', ON_ONE);
    expect(phrases).toHaveLength(20);
    expect(phrases[1]).toMatchObject({ start: 3, end: 5, first: 1, last: 1 });
  });

  it.each([
    ['hits', HITS, 'hit'],
    ['chords', CHORDS, 'chord'],
  ] as const)('of %s that never pause are eight beats', (_, notes, unit) => {
    const [first, second] = getPhrases(notes, unit, ON_ONE);
    expect(first.counted).toEqual({ start: 0, end: 4, count: 8 });
    expect(second.start).toBe(4);
    const [section] = getSections(getPhrases(notes, unit, ON_ONE), ON_ONE, 16);
    expect(section.counted).toEqual({ start: 0, end: 8, count: 16 });
  });

  it('take a hit that is a little early along', () => {
    const early = place([
      { start: 0, end: 0.1 },
      { start: 3.95, end: 4.05 },
      { start: 5, end: 5.1 },
    ]);
    const phrases = getPhrases(early, 'hit', ON_ONE);
    expect(phrases.map((phrase) => phrase.notes.length)).toEqual([1, 2]);
  });

  it('are none without notes', () => {
    expect(getPhrases([], null, ON_ONE)).toEqual([]);
    const all = { width: 'all', beats: 16 } as const;
    expect(getTrackParts([], [], all, ON_ONE)).toEqual([]);
  });
});

describe('sections of the mix', () => {
  it.each([
    [0, 16],
    [3, 16],
    [19, 16],
    [2.4, 16],
    [0, 64],
  ])('from beat %s, of %s beats, cover the song', (shift, size) => {
    const parts = getMixSections({ beats: BEATS, shift }, size);
    expect(parts[0].start).toBe(0);
    expect(parts.at(-1)!.end).toBe(SECONDS);
    parts.slice(1).forEach((part, i) => expect(part.start).toBe(parts[i].end));
    parts
      .slice(1, -1)
      .forEach(({ count }) => expect(count).toBeCloseTo(size, 6));
    for (const part of parts)
      expect(findPartAt(parts, getRest(part))).toBe(part);
  });

  it('are eight seconds without a beat', () => {
    const beats = getEvenBeats(20);
    const spans = getMixSections({ beats, shift: 0 }, 16);
    expect(spans.map(({ start, end }) => [start, end])).toEqual([
      [0, 8],
      [8, 16],
      [16, 20],
    ]);
  });
});

describe('a step of a section', () => {
  it('goes on by a phrase', () => {
    const phrases = getPhrases(MELODY, 'note', ON_ONE);
    const [section] = getSections(phrases, ON_ONE, 16);
    const shift = findSectionShift(section, phrases, BEATS, 1)!;
    const moved = getSections(phrases, { beats: BEATS, shift }, 16);
    expect(moved.map(({ first }) => first)).toContain(1);
    expect(findSectionShift(section, phrases, BEATS, -1)).toBeNull();
  });

  it('goes on by a phrase without a beat', () => {
    const phrases = getPhrases(MELODY, 'note', NO_BEAT);
    const [section] = getSections(phrases, NO_BEAT, 16);
    expect([section.first, section.last]).toEqual([0, 3]);
    const shift = findSectionShift(section, phrases, [], 1)!;
    const moved = getSections(phrases, { beats: [], shift }, 16);
    expect([moved[1].first, moved[1].last]).toEqual([1, 4]);
  });

  it('goes on by a beat where beats are counted', () => {
    const phrases = getPhrases(HITS, 'hit', ON_ONE);
    const [section] = getSections(phrases, ON_ONE, 16);
    expect(findSectionShift(section, phrases, BEATS, 1)).toBe(1);
    expect(findSectionShift(section, phrases, BEATS, -1)).toBeNull();
  });
});

describe('what the zoom selects', () => {
  const at = { time: 30, totalTime: SECONDS };
  const widthAt = (views: ReturnType<typeof getMixViews>, history: number) => {
    const { width, beats } = chooseExtent(views, history);
    return width === 'section' ? `section ${beats}` : width;
  };

  it('is wider the further one zooms out', () => {
    const phrases = getPhrases(MELODY, 'note', ON_ONE);
    const views = getTrackViews(MELODY, phrases, MELODY[40], ON_ONE, at);
    const widths = [0.4, 0.75, 2, 8, 15, 30, 60].map((history) =>
      widthAt(views, history),
    );
    expect(widths).toEqual([
      'note',
      'note',
      'phrase',
      'section 16',
      'section 32',
      'section 64',
      'all',
    ]);
  });

  it.each([
    ['chords', CHORDS, 'chord'],
    ['hits', HITS, 'hit'],
  ] as const)('is also a phrase and a section of %s', (_, notes, unit) => {
    const phrases = getPhrases(notes, unit, ON_ONE);
    const views = getTrackViews(notes, phrases, notes[100], ON_ONE, at);
    expect(widthAt(views, 0.75)).toBe('note');
    expect(widthAt(views, 4)).toBe('phrase');
    expect(widthAt(views, 8)).toBe('section 16');
    expect(widthAt(views, 60)).toBe('all');
  });

  it('is all of a track without notes', () => {
    const views = getTrackViews([], [], null, ON_ONE, at);
    expect(chooseExtent(views, 0.75).width).toBe('all');
  });

  it('is all of the mix, close up and far out, and a section between', () => {
    const views = getMixViews(ON_ONE, at);
    const choose = (history: number): Extent => chooseMixExtent(views, history);
    expect(choose(0.75).width).toBe('all');
    expect(choose(8)).toEqual({ width: 'section', beats: 16 });
    expect(choose(17)).toEqual({ width: 'section', beats: 32 });
    expect(choose(60).width).toBe('all');
  });

  it('can always become everything, however short the song', () => {
    for (const totalTime of [2, 9, 17, 40, 400]) {
      const beats = getEvenBeats(totalTime);
      const views = getMixViews({ beats, shift: 0 }, { time: 1, totalTime });
      expect(chooseMixExtent(views, totalTime).width).toBe('all');
    }
  });

  it('can always become a whole track, also one that is a single phrase', () => {
    const [phrase] = getPhrases(MELODY, 'note', NO_BEAT);
    const totalTime = phrase.end + 0.1;
    const phrases = getPhrases(phrase.notes, 'note', NO_BEAT);
    const views = getTrackViews(
      phrase.notes,
      phrases,
      phrase.notes[0],
      NO_BEAT,
      {
        time: 1,
        totalTime,
      },
    );
    // Of a short song, one can see more than there is.
    for (const history of [totalTime, 5 * totalTime]) {
      expect(chooseExtent(views, history).width).toBe('all');
    }
  });

  it('leads from a close view of the mix to a section', () => {
    const views = getMixViews(ON_ONE, at);
    expect(chooseExtent(views, 1)).toEqual({ width: 'section', beats: 16 });
  });

  it('stays what the view was settled on, also a note as long as a view', () => {
    const phrases = getPhrases(MELODY, 'note', ON_ONE);
    const views = getTrackViews(MELODY, phrases, MELODY[40], ON_ONE, at);
    const note: Extent = { width: 'note', beats: 16 };
    expect(chooseExtent(views, 1.5).width).toBe('phrase');
    expect(chooseExtent(withSettled(views, note, 1.4), 1.5).width).toBe('note');
    expect(withSettled(views, note, null)).toBe(views);
  });

  it('is the note where there is no history to go by', () => {
    const phrases = getPhrases(MELODY, 'note', ON_ONE);
    const views = getTrackViews(MELODY, phrases, MELODY[0], ON_ONE, at);
    expect(chooseExtent(views, 0).width).toBe('note');
  });
});

it('comes to rest at the part that ends nearest', () => {
  const phrases = getPhrases(MELODY, 'note', ON_ONE);
  const getEnd = ({ end }: { end: number }) => end;
  expect(findNearestPart(phrases, 6.4, getEnd)?.first).toBe(1);
  expect(findNearestPart(phrases, 6.6, getEnd)?.first).toBe(2);
  expect(findNearestPart([], 1, getEnd)).toBeNull();
  const [phrase] = phrases;
  expect(getRest(phrase)).toBeCloseTo(getNoteEnd(phrase.notes[3]) - 0.04, 6);
});
