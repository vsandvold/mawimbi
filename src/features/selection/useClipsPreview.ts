import { useSignals } from '@preact/signals-react/runtime';
import { type Clip } from '../tracks/clips';
import { type TrackId } from '../tracks/types';
import { signals } from './clipsPreview';

/** What to show of a track instead of its clips, while they are changed. */
export function useClipsPreview(trackId: TrackId): Clip[] | undefined {
  useSignals();
  return signals.clipsPreview.value.get(trackId);
}
