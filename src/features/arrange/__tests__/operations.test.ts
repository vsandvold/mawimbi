import { describe, expect, it } from 'vitest';
import { type NoteEvent } from '../../notes/events';
import { checkClips } from '../../project/checkClips';
import { type Clip, getClipEnd, getClips } from '../../tracks/clips';
import {
  changeEffect,
  changeGain,
  changeLength,
  changePitch,
  getEffect,
  moveNotes,
  removeNotes,
  restoreNotes,
} from '../operations';
import { getSpans } from '../noteSelection';
import { getNoteEnd, type PlacedNote, placeNotes } from '../placedNotes';

const DURATION = 4;
const RECORDING = { duration: DURATION, homeShift: 1 };
const TRACK = { duration: DURATION, startTime: 1 };
/** Four notes that touch, after half a second of silence. */
const EVENTS: NoteEvent[] = [0.5, 1, 2, 3].map((start, i) => ({
  start,
  end: [1, 2, 3, 3.8][i],
  pitches: [60 + i],
  phrase: i < 2 ? 0 : 1,
}));

describe('removing', () => {
  it('leaves a gap from just before a note to just before the next', () => {
    const clips = removeNotes(whole(), [note(whole(), 1)], RECORDING);
    expect(times(clips)).toEqual([
      [1, 0, 0.99],
      [2.99, 1.99, 2.01],
    ]);
  });

  it('gives the recording as it was when all is restored', () => {
    const removed = removeNotes(whole(), [note(whole(), 1)], RECORDING)!;
    const back = restoreNotes(removed, [note(removed, 1)], RECORDING);
    expect(back).toBeNull();
  });

  it('can take out every note, but not what is before the first', () => {
    const clips = removeNotes(whole(), place(whole()), RECORDING);
    expect(times(clips)).toEqual([[1, 0, 0.49]]);
  });

  it('takes along a beginning that is too short to be kept', () => {
    const early = [{ ...EVENTS[0], start: 0.03 }, EVENTS[1]];
    const notes = placeNotes(early, whole(), DURATION, 1);
    expect(removeNotes(whole(), notes.slice(0, 1), RECORDING)).toHaveLength(1);
  });

  it('does not take the note that was moved on top of it', () => {
    const moved = moveNotes(whole(), [note(whole(), 1)], 1, RECORDING)!;
    const clips = removeNotes(moved, [note(moved, 2)], RECORDING)!;
    expect(
      place(clips).map(({ index, isRemoved }) => [index, isRemoved]),
    ).toEqual([
      [0, false],
      [1, false],
      [2, true],
      [3, false],
    ]);
  });
});

describe('effects of a note', () => {
  it('stay with it when it is changed otherwise, and stop at the ends', () => {
    const second = (clips: Clip[]) => [note(clips, 1)];
    const wet = changeEffect(whole(), second(whole()), 'echo', 70, RECORDING)!;
    expect(wet.map(({ echo }) => echo)).toEqual([undefined, 70, undefined]);
    const moved = moveNotes(wet, second(wet), 0.25, RECORDING)!;
    const higher = changePitch(moved, second(moved), 2, RECORDING)!;
    expect(getEffect(higher, second(higher), 'echo')).toBe(70);
    expect(getEffect(higher, [note(higher, 0)], 'echo')).toBe(0);
    const most = changeEffect(wet, second(wet), 'echo', 70, RECORDING)!;
    expect(getEffect(most, place(most), 'echo')).toBe(100);
    expect(checkClips(most, DURATION)).toBeNull();
  });

  it.each(['crush', 'tone', 'echo', 'space'] as const)(
    'leave no trace when %s is taken away',
    (effectId) => {
      const wet = changeEffect(whole(), place(whole()), effectId, 5, RECORDING);
      expect(wet).not.toBeNull();
      const dry = changeEffect(wet!, place(wet!), effectId, -9, RECORDING);
      expect(dry).toBeNull();
    },
  );

  it('are one clip for notes that follow each other', () => {
    const crushed = changeEffect(
      whole(),
      place(whole()).slice(1, 3),
      'crush',
      40,
      RECORDING,
    )!;
    expect(crushed.map(({ crush }) => crush)).toEqual([
      undefined,
      40,
      undefined,
    ]);
  });
});

describe('moving', () => {
  it('takes a note to another time, and leaves its place empty', () => {
    const clips = moveNotes(whole(), [note(whole(), 1)], 0.25, RECORDING);
    expect(times(clips)).toEqual([
      [1, 0, 0.99],
      [2.24, 0.99, 1],
      [2.99, 1.99, 2.01],
    ]);
  });

  it('back and forth changes nothing', () => {
    const moved = moveNotes(whole(), [note(whole(), 1)], 0.3, RECORDING)!;
    const back = moveNotes(moved, [note(moved, 1)], -0.3, RECORDING);
    expect(back).toBeNull();
  });

  it('stops at the beginning of the song', () => {
    const clips = moveNotes(whole(), [note(whole(), 0)], -9, RECORDING)!;
    expect(clips[0].start).toBe(0);
  });

  it('a removed one goes back to where it was recorded', () => {
    const moved = moveNotes(whole(), [note(whole(), 1)], 0.3, RECORDING)!;
    const removed = removeNotes(moved, [note(moved, 1)], RECORDING)!;
    expect(note(removed, 1)).toMatchObject({ isRemoved: true, shift: 1 });
    const back = restoreNotes(removed, [note(removed, 1)], RECORDING);
    expect(back).toBeNull();
  });

  it('keeps the notes of a phrase together', () => {
    const phrase = place(whole()).filter(({ event }) => event.phrase === 1);
    const clips = moveNotes(whole(), phrase, 0.5, RECORDING)!;
    expect(times(clips)).toEqual([
      [1, 0, 1.99],
      [3.49, 1.99, 2.01],
    ]);
  });
});

describe('volume', () => {
  it('changes the note only', () => {
    const clips = changeGain(whole(), [note(whole(), 1)], -3, RECORDING)!;
    expect(clips.map(({ gainDb }) => gainDb)).toEqual([
      undefined,
      -3,
      undefined,
    ]);
    expect(changeGain(clips, [note(clips, 1)], 3, RECORDING)).toBeNull();
  });

  it('stays within what a clip can have', () => {
    const loud = changeGain(whole(), [note(whole(), 1)], 99, RECORDING)!;
    const soft = changeGain(whole(), [note(whole(), 1)], -99, RECORDING)!;
    expect([loud[1].gainDb, soft[1].gainDb]).toEqual([9, -24]);
  });
});

describe('pitch', () => {
  it('changes the note only, and back again nothing', () => {
    const clips = changePitch(whole(), [note(whole(), 1)], 3, RECORDING)!;
    expect(clips.map(({ semitones }) => semitones)).toEqual([
      undefined,
      3,
      undefined,
    ]);
    expect(note(clips, 1)).toMatchObject({ semitones: 3, isRemoved: false });
    expect(changePitch(clips, [note(clips, 1)], -3, RECORDING)).toBeNull();
  });

  it('stays within an octave', () => {
    const high = changePitch(whole(), [note(whole(), 1)], 99, RECORDING)!;
    expect(high[1].semitones).toBe(12);
  });
});

describe('length', () => {
  const longer = (index: number, ratio: number) =>
    changeLength(whole(), [note(whole(), index)], ratio, RECORDING)!;

  it('holds a note from where it began, over the next one', () => {
    const clips = longer(1, 2);
    expect(times(clips)).toEqual([
      [1, 0, 0.99],
      [1.99, 0.99, 1],
      [2.99, 1.99, 2.01],
    ]);
    expect(clips[1].stretch).toBe(2);
    const held = note(clips, 1);
    expect(getNoteEnd(held) - held.from * 2 - held.shift).toBeCloseTo(2, 1);
    expect(place(clips).map(({ index }) => index)).toEqual([0, 1, 2, 3]);
  });

  it('stays between half and double', () => {
    expect(longer(1, 9)[1].stretch).toBe(2);
    expect(longer(1, 0.1)[1].stretch).toBe(0.5);
    const long = longer(1, 2);
    expect(
      changeLength(long, [note(long, 1)], 1.5, RECORDING)![1].stretch,
    ).toBe(2);
  });

  it('there and back in steps changes nothing', () => {
    const step = 2 ** (1 / 4);
    let clips: Clip[] | null = whole();
    for (const ratio of [step, step, step, 1 / step, 1 / step, 1 / step]) {
      const selected = [1, 2].map((index) => note(clips!, index));
      clips = changeLength(clips!, selected, ratio, RECORDING);
    }
    expect(clips).toBeNull();
  });

  it('keeps the proportions of a phrase, and each note apart', () => {
    const phrase = place(whole()).filter(({ event }) => event.phrase === 1);
    const clips = changeLength(whole(), phrase, 0.5, RECORDING)!;
    expect(times(clips)).toEqual([
      [1, 0, 1.99],
      [2.99, 1.99, 1],
      [3.49, 2.99, 1.01],
    ]);
  });

  it('cuts all of a track where its notes begin', () => {
    const track = [{ from: 0, to: DURATION, shift: 1, stretch: 1 }];
    const cuts = place(whole()).map(({ from }) => from);
    const clips = changeLength(whole(), track, 2, RECORDING, cuts)!;
    expect(clips).toHaveLength(5);
    expect(clips.every(({ stretch }) => stretch === 2)).toBe(true);
    expect(getClipEnd(clips[4])).toBeCloseTo(9);
  });

  it('a held note can be moved, made softer, removed and restored', () => {
    let clips = longer(1, 1.5);
    clips = moveNotes(clips, [note(clips, 1)], 0.25, RECORDING)!;
    clips = changeGain(clips, [note(clips, 1)], -3, RECORDING)!;
    const held = clips.find(({ stretch }) => stretch)!;
    expect(held).toMatchObject({ start: 2.24, stretch: 1.5, gainDb: -3 });
    clips = removeNotes(clips, [note(clips, 1)], RECORDING)!;
    expect(clips).toHaveLength(2);
    expect(restoreNotes(clips, [note(clips, 1)], RECORDING)).toBeNull();
  });
});

it('gives valid clips after any sequence of edits', () => {
  const random = createRandom(7);
  const pick = <T>(items: readonly T[]): T =>
    items[Math.floor(random() * items.length)];
  for (let round = 0; round < 60; round++) {
    // Some are exactly as far apart as a clip has to be long.
    let time = random() * 0.1;
    const events: NoteEvent[] = [];
    while (time < DURATION) {
      const length = pick([0.05, 0.08, 0.2, 0.6]);
      events.push({
        start: time,
        end: time + length,
        pitches: [],
        phrase: Math.floor(events.length / 5),
      });
      time += length;
    }
    let clips = whole();
    for (let step = 0; step < 30; step++) {
      const notes = placeNotes(events, clips, DURATION, 1);
      const first = Math.floor(random() * notes.length);
      const selected = notes.slice(first, first + pick([1, 1, 3, 99]));
      const edit = pick([
        () => removeNotes(clips, selected, RECORDING),
        () => restoreNotes(clips, selected, RECORDING),
        () => moveNotes(clips, selected, random() - 0.5, RECORDING),
        () => changeGain(clips, selected, pick([-3, 3]), RECORDING),
        () => changePitch(clips, selected, pick([-5, 5]), RECORDING),
        () => changeLength(clips, selected, pick([0.7, 1.4]), RECORDING),
      ]);
      const next = edit();
      if (next) expect(checkClips(next, DURATION)).toBeNull();
      clips = next ?? whole();
    }
    const all = getSpans([], 'all', clips, RECORDING);
    clips = restoreNotes(clips, all, RECORDING) ?? whole();
    const isHeard = placeNotes(events, clips, DURATION, 1).every(
      (placed) => !placed.isRemoved,
    );
    expect(isHeard).toBe(true);
  }
});

function whole(): Clip[] {
  return getClips(TRACK as Parameters<typeof getClips>[0]);
}

function place(clips: Clip[]): PlacedNote[] {
  return placeNotes(EVENTS, clips, DURATION, RECORDING.homeShift);
}

function note(clips: Clip[], index: number): PlacedNote {
  return place(clips).find((placed) => placed.index === index)!;
}

function times(clips: Clip[] | null): number[][] {
  return clips!.map(({ start, offset, length }) =>
    [start, offset, length].map((time) => Number(time.toFixed(6))),
  );
}

function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}
