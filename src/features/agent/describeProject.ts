import { type ProjectState } from '../project/projectPageReducer';
import { selectConfidentTempo } from '../rhythm/tempo';
import { DEFAULT_EFFECT_AMOUNTS } from '../tracks/EffectsChain';
import { ORIGINAL_PITCH } from '../tracks/pitch';
import { DEFAULT_VOLUME, type Track } from '../tracks/types';
import type TrackNames from './TrackNames';

const UNKNOWN = 'not known yet';

/**
 * The project as the agent sees it, sent with every request (spec 012,
 * decision 3). File names and the title can hold anything, also text that
 * looks like instructions or like our own tags. As JSON without a `<` they
 * cannot leave their place.
 */
export function describeProject(
  { title, tracks }: ProjectState,
  trackNames: TrackNames,
): string {
  const topToBottom = tracks
    .toReversed()
    .map((track) => describeTrack(track, trackNames));
  const json = JSON.stringify({ title, tracksFromTopToBottom: topToBottom });
  return `<project>${json.replaceAll('<', '\\u003c')}</project>`;
}

function describeTrack(track: Track, trackNames: TrackNames) {
  const bpm = selectConfidentTempo(track.tempo)?.bpm;
  return {
    track: trackNames.getName(track.trackId),
    file: track.fileName,
    instrument: track.instrument ?? UNKNOWN,
    volume: track.volume ?? DEFAULT_VOLUME,
    mute: track.mute ?? false,
    solo: track.solo ?? false,
    effects: track.effects ?? DEFAULT_EFFECT_AMOUNTS,
    echoSync: track.echoSync ?? 'off',
    semitones: track.pitchSemitones ?? ORIGINAL_PITCH,
    bpm: bpm === undefined ? UNKNOWN : Math.round(bpm),
  };
}
