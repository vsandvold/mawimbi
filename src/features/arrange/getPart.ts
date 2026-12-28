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
  const clips = getClips(track);
  const events = getEvents(track, analysis) ?? [];
  return {
    clips,
    notes: placeNotes(events, clips, duration, homeShift),
    recording: { duration, homeShift },
  };
}
