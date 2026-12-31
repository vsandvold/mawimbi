import { useSignals } from '@preact/signals-react/runtime';
import { type Clip } from '../tracks/clips';
import { type Curves } from '../tracks/curves';
import { type TrackId } from '../tracks/types';
import { signals } from './clipsPreview';
import { type FocusStop } from './trackInFocus';

/** What to show of a track instead of its clips, while they are changed. */
export function useClipsPreview(trackId: TrackId): Clip[] | undefined {
  useSignals();
  return signals.clipsPreview.value.get(trackId);
}

/** The same for its fades, or those of the mix. `null` is without any. */
export function useCurvesPreview(what: FocusStop): Curves | null | undefined {
  useSignals();
  return signals.curvesPreview.value.get(what);
}
