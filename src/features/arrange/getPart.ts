import { type NoteEvent } from '../notes/events';
import { type FoundInSound, getEvents } from '../notes/getEvents';
import { getClips } from '../tracks/clips';
import { type Track } from '../tracks/types';
import { type Part } from './arrangeParts';
import { placeNotes } from './placedNotes';

/** What a track plays, with its notes. Without any, it is cut on the beat. */
export function getPart(
  track: Track,
  analysis: FoundInSound | undefined,
): Part {
  const { startTime: homeShift, duration = 0 } = track;
  const events = getEvents(track, analysis) ?? NO_EVENTS;
  const basis = [track.clips, homeShift, track.duration];
  const last = known.get(events);
  if (last && basis.every((value, i) => value === last.basis[i])) {
    return last.part;
  }
  const clips = getClips(track);
  const part = {
    clips,
    notes: placeNotes(events, clips, duration, homeShift),
    recording: { duration, homeShift },
  };
  if (events !== NO_EVENTS) known.set(events, { basis, part });
  return part;
}

const NO_EVENTS: NoteEvent[] = [];
/** The last one of each recording: a drag asks for all tracks at each step. */
const known = new WeakMap<NoteEvent[], { basis: unknown[]; part: Part }>();
