import { type ProjectState } from '../project/projectPageReducer';
import { selectConfidentTempo } from '../rhythm/tempo';
import { DEFAULT_EFFECT_AMOUNTS } from '../tracks/EffectsChain';
import { ORIGINAL_PITCH } from '../tracks/pitch';
import { DEFAULT_VOLUME, type Track } from '../tracks/types';
import {
  describeArrangement,
  describeNoteCount,
  describeNotes,
  describePosition,
  describeSelection,
  describeSong,
  UNKNOWN,
} from './describeSong';
import SongDraft from './SongDraft';
import { type SongKnowledge } from './SongKnowledge';
import type TrackNames from './TrackNames';

/**
 * The project as the agent sees it, sent with every request (spec 012,
 * decision 3). File names and the title can hold anything, also text that
 * looks like instructions or like our own tags. As JSON without a `<` they
 * cannot leave their place.
 */
export function describeProject(
  {
    title,
    tracks,
    mixEffects = DEFAULT_EFFECT_AMOUNTS,
    mixCurves,
  }: ProjectState,
  trackNames: TrackNames,
  knowledge: SongKnowledge,
): string {
  const draft = new SongDraft(tracks, knowledge, mixCurves);
  const notes = describeNotes(draft, knowledge);
  const topToBottom = tracks.toReversed().map((track) => {
    const { trackId } = track;
    const isLoaded = track.duration !== undefined;
    return {
      ...describeTrack(track, trackNames),
      ...(isLoaded && describeNoteCount(draft, trackId)),
      ...(isLoaded && describeArrangement(draft, trackId)),
      ...(notes.has(trackId) && { notes: notes.get(trackId) }),
    };
  });
  const json = JSON.stringify({
    title,
    song: { ...describeSong(draft), effects: mixEffects },
    playhead: describePosition(draft, knowledge.getPlayhead()),
    selection: describeSelection(draft, trackNames),
    tracksFromTopToBottom: topToBottom,
  });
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
