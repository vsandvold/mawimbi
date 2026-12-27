// What the agent has to know beside the project itself (spec 013, decision 7).
// The app reads it from its services, tests and the evaluation make it up.

import { type FoundInSound } from '../notes/getEvents';
import { type TrackId } from '../tracks/types';
import { type KeptSelection } from '../workstation/keptSelection';

export type SongKnowledge = {
  /** The notes and beats that were found, or nothing yet. */
  getAnalysis(trackId: TrackId): FoundInSound | undefined;
  /** In seconds of the song. */
  getPlayhead(): number;
  getSelection(): KeptSelection | null;
  getTrackInFocus(): TrackId | null;
};
