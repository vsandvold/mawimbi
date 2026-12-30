import { type InstrumentLabel } from '../classification/instrumentLabels';
import { type Boundaries } from './boundaries';
import { type EventUnit } from './eventUnit';
import { type TrackTempo } from '../rhythm/tempo';
import { type Clip } from './clips';
import { type Curves } from './curves';
import { type EffectAmounts } from './EffectsChain';
import { type EchoSubdivision } from './echoSync';

export type TrackId = string;

export type TrackColor = {
  r: number;
  g: number;
  b: number;
};

// Slider default absent any persisted or loudness-normalized value.
export const DEFAULT_VOLUME = 100;

export type Track = {
  trackId: TrackId;
  color: TrackColor;
  fileName: string;
  index: number;
  instrument?: InstrumentLabel;
  // Display copy of the track's rhythm analysis scalars (spec 007 Goal 4,
  // #559) — two numbers, so they ride on the track record and persist with
  // the project, unlike the beat ticks and onsets, which are bulk and live
  // in the `rhythms` store. Absent until analysis lands, or if it failed.
  tempo?: TrackTempo;
  startTime: number;
  // Length of the recording in seconds. Tracks saved before it was kept get it
  // when their sound is loaded.
  duration?: number;
  // What is played of the recording, in the order of `start`. Absent for the
  // whole recording at `startTime`; read it with `getClips`. An empty list is
  // a silent track.
  clips?: Clip[];
  // How its settings change over the song, on top of them. Absent without any.
  curves?: Curves;
  effects?: EffectAmounts;
  // Committed Echo subdivision (spec 007 Goal 5, #560). The *subdivision* is
  // what persists, not a delay time: the seconds are derived from whatever
  // tempo estimate the track has when the echo is played or rendered, so a
  // later re-estimate moves the echo with the BPM the drawer shows instead
  // of leaving the two disagreeing. Absent means the fixed default delay.
  echoSync?: EchoSubdivision;
  // Absent at the original pitch. The shifted audio is not stored but rendered
  // again on loading (spec 011, decision 3).
  pitchSemitones?: number;
  // What one event of the track is, if the user has said so (spec 013,
  // decision 0). Absent, Mawimbi chooses.
  unit?: EventUnit;
  // The user's corrections of where events begin. Absent without any.
  boundaries?: Boundaries;
  volume?: number;
  mute?: boolean;
  solo?: boolean;
};
