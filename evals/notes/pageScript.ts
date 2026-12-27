// Runs in the browser, where `hearRecordings.ts` loads it.

import { analyseRhythm } from '../../src/features/rhythm/RhythmAnalyser';
import { extractMelody } from '../../src/features/transcription/MelodyExtractor';
import { type Heard } from './hearRecordings';

/** The rate that most recordings have, and that the onsets need. */
const SAMPLE_RATE = 44100;

declare global {
  interface Window {
    hearRecording: (url: string) => Promise<Heard>;
  }
}

window.hearRecording = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Cannot load ${url}`);
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const audio = await context.decodeAudioData(await response.arrayBuffer());
  const mono = audio.getChannelData(0);
  return {
    melody: await extractMelody(mono, SAMPLE_RATE),
    rhythm: await analyseRhythm(mono, SAMPLE_RATE),
  };
};
