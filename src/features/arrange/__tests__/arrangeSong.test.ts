import { describe, expect, it } from 'vitest';
import { type NoteEvent } from '../../notes/events';
import { checkClips } from '../../project/checkClips';
import { type Clip } from '../../tracks/clips';
import { getTiming, type Part } from '../arrangeParts';
import {
  changeSongEffect,
  changeSongGain,
  copyTime,
  getSongEffect,
  getSongGain,
  moveTime,
  pasteTime,
  removeTime,
  repeatTime,
} from '../arrangeSong';
import {
  pasteSelection,
  placeSelection,
  repeatNotes,
  type Selection,
  trimEnd,
  trimStart,
} from '../arrangeTrack';
import { getNoteStart, placeNotes } from '../placedNotes';

const BEAT_S = 0.5;
const DURATION = 16;
const ON_BEAT = getTiming(BEAT_S, true);
const OFF_BEAT = getTiming(BEAT_S, false);
const WHOLE: Clip = { id: 'all', start: 0, offset: 0, length: DURATION };

type NoteTimes = [start: number, end: number];

/** One on each beat, up to the next. */
const ON_EACH = (offset = 0): NoteTimes[] =>
  Array.from({ length: DURATION / BEAT_S }, (_, i) => [
    i * BEAT_S + (i > 0 ? offset : 0),
    (i + 1) * BEAT_S + offset,
  ]);

describe('changing the volume of the song', () => {
  it('changes a part of every track, or all of it', () => {
    const parts = [makePart(ON_EACH()), makePart(ON_EACH())];
    const span = { start: 4, end: 8 };
    const gains = (clips: Clip[] | null) =>
      clips!.map(({ start, gainDb = 0 }) => [Math.round(start), gainDb]);
    for (const clips of changeSongGain(parts, span, -3, ON_BEAT)) {
      expect(gains(clips)).toEqual([
        [0, 0],
        [4, -3],
        [8, 0],
      ]);
    }
    for (const clips of changeSongGain(parts, null, -3, ON_BEAT)) {
      expect(gains(clips)).toEqual([[0, -3]]);
    }
  });
});

it('reads the volume of a section from its own notes', () => {
  // The note comes a little late, so the piece before it reaches into the beat.
  const parts = [makePart(ON_EACH(0.05)), makePart(ON_EACH())];
  const span = { start: 4, end: 8 };
  const arranged = changeSongGain(parts, span, -6, ON_BEAT);
  const softer = parts.map((part, i) => ({ ...part, clips: arranged[i]! }));
  expect(getSongGain(softer, span, ON_BEAT)).toBe(-6);
  expect(getSongGain(softer, { start: 0, end: 4 }, ON_BEAT)).toBe(0);
  expect(getSongGain(softer, null, ON_BEAT)).toBe(0);
});

describe('an effect on a section', () => {
  it('goes to every track, on top of what is there, and can be taken away', () => {
    const span = { start: 4, end: 8 };
    const parts = [makePart(ON_EACH()), makePart(ON_EACH(-0.03))];
    const amounts = (clips: Clip[] | null) =>
      clips!.map(({ start, echo = 0 }) => [Math.round(start), echo]);
    const change = (from: typeof parts, by: number) =>
      from.map((part, i) => ({
        ...part,
        clips: changeSongEffect(from, span, 'echo', by, ON_BEAT)[i] ?? [WHOLE],
      }));

    const [first, second] = change(parts, 40);
    for (const { clips } of [first, second]) {
      expect(amounts([...clips])).toEqual([
        [0, 0],
        [4, 40],
        [8, 0],
      ]);
    }
    // Only one of them has it from before.
    const mixed = [first, parts[1]];
    expect(getSongEffect(mixed, span, 'echo', ON_BEAT)).toBe(40);
    expect(getSongEffect(mixed, span, 'space', ON_BEAT)).toBe(0);
    const later = { start: 8, end: 12 };
    expect(getSongEffect(mixed, later, 'echo', ON_BEAT)).toBe(0);
    const [more, less] = change(mixed, 10);
    expect(amounts([...more.clips])[1]).toEqual([4, 50]);
    expect(amounts([...less.clips])[1]).toEqual([4, 10]);
    expect(changeSongEffect(mixed, span, 'echo', -40, ON_BEAT)).toEqual([
      null,
      null,
    ]);
  });
});

describe('removing time', () => {
  it('closes the gap in every track, each cut at its own note', () => {
    const [drums, guitar] = arrange(
      [makePart(ON_EACH()), makePart(ON_EACH(-0.03))],
      (parts) => removeTime(parts, { start: 4, end: 8 }, ON_BEAT),
    );
    expect(times(drums)).toEqual([
      [0, 0, 3.99],
      [3.99, 7.99, 8.01],
    ]);
    // The attack that comes a little early is not cut off.
    expect(times(guitar)).toEqual([
      [0, 0, 3.96],
      [3.96, 7.96, 8.04],
    ]);
  });

  it('lets a held note ring on for a beat, and takes along its end', () => {
    const part = makePart([
      [3, 5.5],
      [7.5, 8.75],
      [9, 9.5],
    ]);
    const [clips] = removeTime([part], { start: 4, end: 8 }, ON_BEAT);
    expect(times(clips)).toEqual([
      // One beat longer, and fading.
      [0, 0, 4.49],
      // Not the rest of the one that began at 7.5.
      [4.99, 8.99, 7.01],
    ]);
    expect(clips![0].fadeOut).toBeCloseTo(BEAT_S);
  });

  it('lets a note that dies away sooner do so', () => {
    const part = makePart([
      [3, 4.2],
      [8, 9],
    ]);
    const [clips] = removeTime([part], { start: 4, end: 8 }, ON_BEAT);
    expect(clips![0].fadeOut).toBeCloseTo(0.21);
  });

  it('leaves no hole in a sound that is held throughout', () => {
    const pad = makePart([[0, DURATION]]);
    const [clips] = removeTime([pad], { start: 4, end: 8 }, ON_BEAT);
    expect(times(clips)).toEqual([
      [0, 0, 3.99],
      [3.99, 7.99, 8.01],
    ]);
    const [short] = removeTime([pad], { start: 0, end: 8 }, ON_BEAT);
    expect(times(short)).toEqual([[0, 7.99, 8.01]]);
  });

  it('keeps all in time when the song begins with an early note', () => {
    const [drums, guitar] = removeTime(
      [makePart(ON_EACH()), makePart(ON_EACH(-0.03))],
      { start: 0, end: 4 },
      ON_BEAT,
    );
    expect(times(guitar)).toEqual([[0, 3.96, 12.04]]);
    // 40 ms: 30 for the note, and 10 for its attack.
    expect(times(drums)).toEqual([[0.03, 3.99, 12.01]]);
  });

  it('cuts exactly there if asked to', () => {
    const [clips] = removeTime(
      [makePart([])],
      { start: 4.1, end: 8.2 },
      OFF_BEAT,
    );
    expect(times(clips)).toEqual([
      [0, 0, 4.09],
      [4.09, 8.19, 7.81],
    ]);
  });

  it('can leave a track empty, and an empty one as it is', () => {
    const early = makePart(ON_EACH(), [{ ...WHOLE, length: 2 }]);
    const silent = makePart([], []);
    expect(removeTime([early, silent], { start: 0, end: 4 }, ON_BEAT)).toEqual([
      [],
      [],
    ]);
  });
});

describe('repeating, copying and moving time', () => {
  it('puts copies in, and moves the rest back', () => {
    const [clips] = repeatTime(
      [makePart(ON_EACH())],
      { start: 2, end: 4 },
      2,
      ON_BEAT,
    );
    expect(times(clips)).toEqual([
      [0, 0, 3.99],
      [3.99, 1.99, 2],
      // The last copy runs on into the rest.
      [5.99, 1.99, 14.01],
    ]);
  });

  it('pastes what was copied, also when it is gone meanwhile', () => {
    const part = makePart(ON_EACH());
    const span = { start: 4, end: 8 };
    const sounds = (clips: Clip[] | null) =>
      place(ON_EACH(), clips!).map((note) => [
        getNoteStart(note).toFixed(3),
        note.event.start,
      ]);
    for (const to of [0, 8, 12]) {
      const [copied] = copyTime([part], span, to, ON_BEAT);
      const [pasted] = pasteTime(
        [part],
        [part],
        span,
        { to, isAfter: false },
        ON_BEAT,
      );
      expect(sounds(pasted)).toEqual(sounds(copied));
    }
    const [rest] = removeTime([part], span, ON_BEAT);
    const after = {
      ...part,
      clips: rest!,
      notes: place(ON_EACH(), rest!),
    };
    const [moved] = pasteTime(
      [after],
      [part],
      span,
      { to: 0, isAfter: false },
      ON_BEAT,
    );
    expect(sounds(moved)).toEqual(
      sounds(moveTime([part], span, 0, ON_BEAT)[0]),
    );
    // A track that was not there gets silence.
    const [added] = pasteTime(
      [part],
      [null],
      span,
      { to: 0, isAfter: false },
      ON_BEAT,
    );
    expect(getNoteStart(place(ON_EACH(), added!)[0])).toBeCloseTo(4);
  });

  it('keeps the pulse', () => {
    const part = makePart(ON_EACH());
    const [clips] = repeatTime([part], { start: 4, end: 8 }, 3, ON_BEAT);
    const starts = place(ON_EACH(), clips!).map(getNoteStart);
    expect(starts).toHaveLength(32 + 24);
    starts.forEach((start, i) => expect(start).toBeCloseTo(i * BEAT_S));
  });

  it('puts a copy somewhere else', () => {
    const [clips] = copyTime(
      [makePart(ON_EACH())],
      { start: 8, end: 10 },
      0,
      ON_BEAT,
    );
    // From just before the first note, so all is 10 ms later.
    expect(times(clips)).toEqual([
      [0, 7.99, 2],
      [2.01, 0, 16],
    ]);
  });

  it.each([
    [12, [0, 8, 4, 12]],
    [0, [4, 0, 8, 12]],
    [16, [0, 8, 12, 4]],
    [6, [0, 4, 8, 12]],
  ])('moves a part to %s', (to, order) => {
    const [clips] = moveTime(
      [makePart(ON_EACH())],
      { start: 4, end: 8 },
      to,
      ON_BEAT,
    );
    const heard = place(ON_EACH(), clips ?? [WHOLE]);
    const firsts = [0, 8, 16, 24].map((i) => heard[i].event.start);
    expect(firsts).toEqual(order);
    expect(heard).toHaveLength(32);
  });

  it('is as recorded again when the copies are taken out', () => {
    const parts = [makePart(ON_EACH()), makePart(ON_EACH(-0.03))];
    const repeated = arrange(parts, (all) =>
      repeatTime(all, { start: 4, end: 6 }, 1, ON_BEAT),
    );
    const again = repeated.map((clips, i) =>
      makePart(ON_EACH(i === 0 ? 0 : -0.03), clips!),
    );
    expect(removeTime(again, { start: 6, end: 8 }, ON_BEAT)).toEqual([
      null,
      null,
    ]);
  });
});

describe('one track', () => {
  /** Two phrases of four beats. */
  const NOTES: NoteTimes[] = [
    [2, 2.5],
    [2.5, 3],
    [3, 3.4],
    [6, 6.5],
    [6.5, 7.5],
    [10, 11],
  ];
  const part = makePart(NOTES);
  const select = (...indices: number[]): Selection => {
    const notes = part.notes.filter(({ index }) => indices.includes(index));
    return { notes, spans: notes };
  };

  it('repeats a phrase in place of what is there', () => {
    const clips = repeatNotes(
      part,
      select(0, 1, 2),
      { start: 2, length: 2 },
      2,
      ON_BEAT,
    )!;
    // The next phrase gave way, and the last note is where it was.
    expect(starts(clips)).toEqual([2, 2.5, 3, 4, 4.5, 5, 6, 6.5, 7, 10]);
  });

  it('pasted after itself, it is the same as repeated', () => {
    const selection = select(0, 1, 2);
    const period = { start: 2, length: 2 };
    const after = { selection, start: 4, end: 6 };
    const pasted = pasteSelection(
      part,
      { part, selection },
      { shift: 2, isAdded: false, after },
      ON_BEAT,
    )!;
    const repeated = repeatNotes(part, selection, period, 1, ON_BEAT)!;
    const bare = (clips: Clip[]) => clips.map((clip) => ({ ...clip, id: '' }));
    expect(bare(pasted)).toEqual(bare(repeated));
  });

  it('pastes a phrase that is gone, elsewhere', () => {
    const selection = select(3, 4);
    const rest: Part = {
      ...part,
      clips: part.clips.map((clip) => ({ ...clip, length: 5 })),
      notes: part.notes.filter(({ index }) => index < 3),
    };
    const pasted = pasteSelection(
      rest,
      { part, selection },
      { shift: 4, isAdded: false },
      ON_BEAT,
    )!;
    expect(starts(pasted)).toEqual([2, 2.5, 3, 10, 10.5]);
  });

  it('copies a phrase over another, and leaves the rest', () => {
    const clips = placeSelection(
      part,
      select(3, 4),
      { shift: 4, isCopy: true, isAdded: false },
      ON_BEAT,
    )!;
    expect(starts(clips)).toEqual([2, 2.5, 3, 6, 6.5, 10, 10.5]);
  });

  it('moves a phrase, and adds a single note to what is there', () => {
    const moved = placeSelection(
      part,
      select(3, 4),
      { shift: -4, isCopy: false, isAdded: false },
      ON_BEAT,
    )!;
    expect(starts(moved)).toEqual([2, 2.5, 10]);
    const added = placeSelection(
      part,
      select(5),
      { shift: -8, isCopy: false, isAdded: true },
      ON_BEAT,
    )!;
    expect(starts(added)).toEqual([2, 2, 2.5, 3, 6, 6.5]);
  });

  it('repeats a recorded loop, also one that is a little too long', () => {
    const loop: Part = {
      clips: [{ ...WHOLE, length: 2.04 }],
      notes: placeNotes(
        toEvents([
          [0, 0.5],
          [1, 1.5],
        ]),
        [{ ...WHOLE, length: 2.04 }],
        2.04,
        0,
      ),
      recording: { duration: 2.04, homeShift: 0 },
    };
    const all = {
      notes: loop.notes,
      spans: [{ from: 0, to: 2.04, shift: 0, stretch: 1 }],
    };
    const clips = repeatNotes(loop, all, { start: 0, length: 2 }, 3, ON_BEAT)!;
    const heard = placeNotes(
      loop.notes.map(({ event }) => event),
      clips,
      2.04,
      0,
    );
    expect(heard.map(getNoteStart).map(round)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
  });

  it('begins later, and earlier again', () => {
    const later = trimStart(part, 6, ON_BEAT)!;
    expect(starts(later)).toEqual([6, 6.5, 10]);
    const again = trimStart({ ...part, clips: later }, 0, ON_BEAT);
    expect(again).toBeNull();
  });

  it('ends earlier, and later again', () => {
    const earlier = trimEnd(part, 6, ON_BEAT)!;
    expect(starts(earlier)).toEqual([2, 2.5, 3]);
    const again = trimEnd({ ...part, clips: earlier }, 99, ON_BEAT);
    expect(again).toBeNull();
  });
});

describe('over a whole song', () => {
  const SECONDS = 240;
  const all = { start: 0, end: SECONDS };
  const recording = { duration: SECONDS, homeShift: 0 };
  const events: NoteEvent[] = Array.from({ length: 960 }, (_, i) => ({
    start: i / 4,
    end: (i + 1) / 4,
    pitches: [60],
    phrase: Math.floor(i / 8),
  }));
  const makeLong = (clips: readonly Clip[]): Part => ({
    clips,
    notes: placeNotes(events, clips, SECONDS, 0),
    recording,
  });
  it('does not make the panels wait, even with a thousand clips', () => {
    const pieces = Array.from({ length: 960 }, (_, i) => ({
      id: `${i}`,
      start: i / 4,
      offset: i / 4,
      length: 1 / 4,
      echo: 1 + (i % 9),
    }));
    const parts = Array.from({ length: 8 }, () => makeLong(pieces));
    const startedAt = performance.now();
    expect(getSongEffect(parts, all, 'echo', ON_BEAT)).toBe(9);
    // Some 20 ms. It was seconds when each clip was compared with each note.
    expect(performance.now() - startedAt).toBeLessThan(500);
  });
});

it('gives valid clips after any sequence of edits', () => {
  const random = createRandom(11);
  const pick = <T>(items: readonly T[]): T =>
    items[Math.floor(random() * items.length)];
  for (let round = 0; round < 40; round++) {
    const sources = [0, 1, 2].map(() => randomNotes(random));
    let all = sources.map((notes) => makePart(notes));
    for (let step = 0; step < 15; step++) {
      const start = Math.floor(random() * 20) * BEAT_S + pick([0, 0.07]);
      const span = { start, end: start + pick([1, 4, 8]) * BEAT_S };
      const to = Math.floor(random() * 30) * BEAT_S;
      const timing = pick([ON_BEAT, OFF_BEAT]);
      const one = pick(all);
      const notes = one.notes.filter(
        (note) => getNoteStart(note) >= start && getNoteStart(note) < span.end,
      );
      const selection = { notes, spans: notes };
      const onlyOne = (clips: Clip[] | null) =>
        all.map((part) => (part === one ? clips : [...part.clips]));
      const edit = pick([
        () => removeTime(all, span, timing),
        () => repeatTime(all, span, pick([1, 2]), timing),
        () => copyTime(all, span, to, timing),
        () => moveTime(all, span, to, timing),
        () => onlyOne(trimStart(one, to, timing)),
        () => onlyOne(trimEnd(one, to, timing)),
        () =>
          onlyOne(repeatNotes(one, selection, { start, length: 2 }, 2, timing)),
        () =>
          onlyOne(
            placeSelection(
              one,
              selection,
              {
                shift: to - start,
                isCopy: random() < 0.5,
                isAdded: random() < 0.5,
              },
              timing,
            ),
          ),
      ]);
      all = edit().map((clips, i) => {
        if (clips) expect(checkClips(clips, DURATION)).toBeNull();
        // Repeats double it again and again.
        const few = clips && clips.length > 200 ? null : clips;
        return makePart(sources[i], few ?? [WHOLE]);
      });
    }
  }
});

function randomNotes(random: () => number): NoteTimes[] {
  const notes: NoteTimes[] = [];
  for (let time = random(); time < DURATION; time += 0.05 + random()) {
    notes.push([time, time + 0.05 + 2 * random()]);
  }
  return notes.map(([start, end], i) => [
    start,
    Math.min(end, notes[i + 1]?.[0] ?? DURATION),
  ]);
}

function toEvents(notes: NoteTimes[]): NoteEvent[] {
  return notes.map(([start, end], i) => ({
    start,
    end,
    pitches: [60],
    phrase: Math.floor(i / 4),
  }));
}

function place(notes: NoteTimes[], clips: readonly Clip[]) {
  return placeNotes(toEvents(notes), clips, DURATION, 0);
}

function makePart(notes: NoteTimes[], clips: readonly Clip[] = [WHOLE]): Part {
  return {
    clips,
    notes: place(notes, clips),
    recording: { duration: DURATION, homeShift: 0 },
  };
}

function arrange<T>(parts: Part[], edit: (parts: Part[]) => T): T {
  return edit(parts);
}

/** Where the notes of `NOTES` are heard. */
function starts(clips: Clip[]): number[] {
  const notes: NoteTimes[] = [
    [2, 2.5],
    [2.5, 3],
    [3, 3.4],
    [6, 6.5],
    [6.5, 7.5],
    [10, 11],
  ];
  return place(notes, clips)
    .filter((note) => !note.isRemoved)
    .map(getNoteStart)
    .map(round);
}

function times(clips: Clip[] | null): number[][] {
  return clips!.map(({ start, offset, length }) =>
    [start, offset, length].map(round),
  );
}

function round(time: number): number {
  return Number(time.toFixed(4));
}

function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}
