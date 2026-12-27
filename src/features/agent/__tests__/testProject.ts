import ProjectHistory from '../../project/ProjectHistory';
import {
  ADD_TRACK,
  createInitialState,
  SET_TRACK_TEMPO,
} from '../../project/projectPageReducer';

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
