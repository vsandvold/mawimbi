import { type Track } from '../tracks/types';
import { getInstrumentDisplayName } from './instrumentIcons';

export function hasInstrument({ instrument }: Track): boolean {
  return instrument !== undefined && instrument !== 'unknown';
}

export function getTrackName(track: Track): string {
  return track.instrument && hasInstrument(track)
    ? getInstrumentDisplayName(track.instrument)
    : track.fileName;
}
