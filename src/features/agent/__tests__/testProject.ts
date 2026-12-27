import { type FoundInSound } from '../../notes/getEvents';
import ProjectHistory from '../../project/ProjectHistory';
import {
  ADD_TRACK,
  createInitialState,
  SET_TRACK_TEMPO,
} from '../../project/projectPageReducer';
import { type KeptSelection } from '../../workstation/keptSelection';
import { type SongKnowledge } from '../SongKnowledge';

/** The drums at the top of the mixer, with a tempo, and the guitar below. */
export function createProject() {
  const history = new ProjectHistory(createInitialState('project'));
  for (const trackId of ['guitar', 'drums']) {
    history.dispatch([
      ADD_TRACK,
      { trackId, fileName: `${trackId}.wav`, duration: 180, volume: 50 },
    ]);
  }
  const tempo = { bpm: 119.6, confidence: 3 };
  history.dispatch([SET_TRACK_TEMPO, { trackId: 'drums', tempo }]);
  return new ProjectHistory(history.getState());
}

/** Notes, beats and what is selected, as far as a test sets them. */
export function createKnowledge(
  known: Partial<{
    sounds: Record<string, FoundInSound>;
    playhead: number;
    selection: KeptSelection | null;
    trackInFocus: string | null;
  }> = {},
): SongKnowledge {
  return {
    getAnalysis: (trackId) => known.sounds?.[trackId],
    getPlayhead: () => known.playhead ?? 0,
    getSelection: () => known.selection ?? null,
    getTrackInFocus: () => known.trackInFocus ?? null,
  };
}

const ONSET_LEAD_S = 0.013;

/** A melody with a note of half a second at each of these times. */
export function createSound(beginnings: number[], midiNote = 60): FoundInSound {
  const notes = beginnings.map((startTime) => ({
    startTime,
    endTime: startTime + 0.5,
    midiNote,
    confidence: 0.8,
  }));
  return {
    melody: { notes, strictNotes: notes, timeResolution: 0.01 },
    rhythm: createRhythm(beginnings, 0),
  };
}

/** A hit every half second, for as long as the tracks are. */
export const DRUM_BEATS: FoundInSound = {
  melody: { notes: [], strictNotes: [], timeResolution: 0.01 },
  rhythm: createRhythm(
    Array.from({ length: 360 }, (_, i) => i / 2),
    3,
  ),
};

function createRhythm(times: number[], confidence: number) {
  const onsets = times.map((time) => time - ONSET_LEAD_S);
  const ticks = confidence > 0 ? times : [];
  return { bpm: 120, confidence, ticks, onsets };
}
