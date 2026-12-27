import { useCallback } from 'react';
import useMessage from '../../shared/message';
import { type TrackId } from '../tracks/types';
import { askToKeepStorage, saveAudioData } from './ProjectStorageService';

type NewTrackAudio = {
  trackId: TrackId;
  name: string;
  audioData: ArrayBuffer;
  messageKey: string;
};

/**
 * Stores the sound of a new track and says whether that worked. If it did not,
 * the user has been told: the track is there until the page closes, and
 * nothing else shows that it will be gone.
 */
export const useStoreTrackAudio = () => {
  const message = useMessage();

  return useCallback(
    async ({ trackId, name, audioData, messageKey }: NewTrackAudio) => {
      try {
        await saveAudioData(trackId, audioData);
      } catch (error) {
        console.warn('[storage] Could not save the audio of a track', error);
        message(`${name} is not saved. ${describeStorageFailure(error)}`, {
          type: 'warning',
          key: messageKey,
          isLasting: true,
        });
        return false;
      }
      // Not awaited: Firefox asks the user, who may take their time.
      askToKeepStorage();
      return true;
    },
    [message],
  );
};

export function describeStorageFailure(error: unknown): string {
  const isStorageFull =
    (error as DOMException | null)?.name === 'QuotaExceededError';
  return isStorageFull
    ? 'Storage is full. Export your mix or delete a project.'
    : 'Storing failed.';
}
