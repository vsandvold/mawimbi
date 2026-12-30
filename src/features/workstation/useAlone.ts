import { useEffect } from 'react';
import { type TrackId } from '../tracks/types';
import { useTrackService } from '../tracks/useTrackService';

/** While it is on, only this track is heard, however playing was started. */
export function useAlone(trackId: TrackId, isOn: boolean): void {
  const { setAlone } = useTrackService();
  useEffect(() => {
    if (!isOn) return;
    setAlone(trackId);
    return () => setAlone(null);
    // The hook's object stands for a service that stays the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId, isOn]);
}
