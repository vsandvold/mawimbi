import { type Clip } from '../tracks/clips';
import { type Part } from './arrangeParts';
import { type Selection } from './arrangeTrack';
import { restoreNotes, tidy } from './operations';
import { getNoteStart, type PlacedNote } from './placedNotes';

/** On each side. Enough that one moved note among them does not count. */
const NEIGHBOURS = 3;

/**
 * Puts notes back as they were recorded. After the song was arranged anew,
 * that is where the notes around them are now, not where the recording had
 * them. `isAtHome` is for a whole track, which has nothing around it.
 */
export function restoreInPlace(
  { clips, notes, recording }: Part,
  selection: Selection,
  isAtHome: boolean,
): Clip[] | null {
  const homeShift = isAtHome
    ? recording.homeShift
    : (findShiftAround(notes, selection.notes) ?? recording.homeShift);
  const here = { ...recording, homeShift };
  const restored = restoreNotes(clips, selection.spans, here);
  if (restored || homeShift === recording.homeShift) return restored;
  // It is whole again, but still not where it was recorded.
  const whole = {
    id: crypto.randomUUID(),
    start: homeShift,
    offset: 0,
    length: recording.duration,
  };
  return tidy([whole], recording);
}

function findShiftAround(
  notes: readonly PlacedNote[],
  selected: readonly PlacedNote[],
): number | null {
  const first = notes.indexOf(selected[0]);
  const last = notes.indexOf(selected.at(-1)!);
  const taken = new Set(selected);
  const isHeard = (note: PlacedNote) => !note.isRemoved && !taken.has(note);
  const around = [
    ...notes.slice(0, first).filter(isHeard).slice(-NEIGHBOURS),
    ...notes
      .slice(last + 1)
      .filter(isHeard)
      .slice(0, NEIGHBOURS),
  ];
  const shifts = around
    .map((note) => getNoteStart(note) - note.event.start)
    .sort((a, b) => a - b);
  return shifts[shifts.length >> 1] ?? null;
}
