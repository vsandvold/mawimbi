// A single note, at once, while its pitch is chosen. Played faster or slower,
// so nothing has to be rendered first. An edit sounds better than this.

import type * as ToneType from 'tone';
import { connect, dbToGain } from 'tone';

export type NoteSound = {
  /** Where it is in the recording, in seconds. */
  offset: number;
  length: number;
  /** On top of the pitch of the track. */
  semitones: number;
  gainDb: number;
};

const LONGEST_S = 0.5;
const FADE_S = 0.01;
const SEMITONES_PER_OCTAVE = 12;

/** Returns how to stop it. */
export function soundNote(
  context: ToneType.BaseContext,
  recording: AudioBuffer,
  { offset, length, semitones, gainDb }: NoteSound,
  output: ToneType.ToneAudioNode,
): () => void {
  const rate = 2 ** (semitones / SEMITONES_PER_OCTAVE);
  const seconds = Math.min(LONGEST_S, length / rate);
  const level = dbToGain(gainDb);
  const begin = context.immediate();
  const end = begin + Math.max(seconds, 2 * FADE_S);
  const source = context.createBufferSource();
  source.buffer = recording;
  source.playbackRate.value = rate;
  const gain = context.createGain();
  gain.gain.value = 0;
  gain.gain.setValueAtTime(0, begin);
  gain.gain.linearRampToValueAtTime(level, begin + FADE_S);
  gain.gain.setValueAtTime(level, end - FADE_S);
  gain.gain.linearRampToValueAtTime(0, end);
  source.connect(gain);
  connect(gain, output);
  source.onended = () => gain.disconnect();
  source.start(begin, offset);
  source.stop(end);
  return () => {
    const now = context.immediate();
    if (now >= end - FADE_S) return;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, FADE_S / 3);
    source.stop(now + 2 * FADE_S);
  };
}
