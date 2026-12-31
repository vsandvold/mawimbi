import { type Track } from './types';

export type PitchShift = {
  semitones: number;
  /** A voice keeps its formants, or it would sound like a smaller singer. */
  isVoice: boolean;
};

export const MIN_SEMITONES = -12;
export const MAX_SEMITONES = 12;
export const ORIGINAL_PITCH = 0;

/** Whether its pitch changes as that of a singer does, who stays the same. */
export function isVoice({ instrument }: Pick<Track, 'instrument'>): boolean {
  return instrument === 'vocals';
}

/** Two shifts with the same name sound the same. */
export function getShiftName({ semitones, isVoice }: PitchShift): string {
  return isVoice ? `${semitones}voice` : String(semitones);
}
