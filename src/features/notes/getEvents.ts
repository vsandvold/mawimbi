import { type TrackAnalysis } from '../analysis/TrackAnalysisCache';
import { type Track } from '../tracks/types';
import {
  findEvents,
  getMiddlePitch,
  soundsInChords,
  soundsUnpitched,
  type FoundSound,
  type Material,
  type NoteEvent,
} from './events';
import { type EventUnit } from '../tracks/eventUnit';

const UNITS: Record<Material, EventUnit> = {
  line: 'note',
  bass: 'note',
  chords: 'chord',
  hits: 'hit',
};

/** E3. Half of the notes of a bass are lower, and seldom those of a guitar. */
const BASS_MIDI = 52;

/** The part of an analysis that events are made from. */
export type FoundInSound = Pick<TrackAnalysis, 'melody' | 'rhythm'>;

/**
 * The events of a track, in seconds of its recording, or `null` while they
 * are not known yet: notes and onsets are found in the background.
 */
export function getEvents(
  track: Track,
  analysis: FoundInSound | undefined,
): NoteEvent[] | null {
  const sound = getSound(analysis);
  if (!sound) return null;
  return findEvents(sound, getMaterial(track, sound), track.boundaries);
}

/** What one event is, or `null` while that is not known yet. */
export function getEventUnit(
  track: Track,
  analysis: FoundInSound | undefined,
): EventUnit | null {
  if (track.unit) return track.unit;
  const sound = getSound(analysis);
  return sound && UNITS[getMaterial(track, sound)];
}

function getSound(analysis: FoundInSound | undefined): FoundSound | null {
  if (!analysis?.melody || !analysis.rhythm) return null;
  const { notes, strictNotes } = analysis.melody;
  return { notes, strictNotes, onsets: analysis.rhythm.onsets };
}

/**
 * The sound decides, because the recognised instrument is wrong too often: it
 * names 9 of 17 bass lines and 5 of 12 drum loops. It also cannot tell chords
 * from a solo on the same guitar (spec 013, open question 4).
 */
function getMaterial({ unit, instrument }: Track, sound: FoundSound): Material {
  if (unit === 'hit' || (!unit && soundsUnpitched(sound))) return 'hits';
  if (unit === 'chord') return 'chords';
  if (instrument === 'bass') return 'bass';
  if (!unit && soundsInChords(sound.notes)) return 'chords';
  // A low voice is still a voice: it glides, and an onset detector is lost.
  return instrument !== 'vocals' && soundsLow(sound) ? 'bass' : 'line';
}

function soundsLow(sound: FoundSound): boolean {
  const middle = getMiddlePitch(sound);
  return middle !== null && middle < BASS_MIDI;
}
