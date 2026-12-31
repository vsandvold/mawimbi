import { useContext } from 'react';
import { useSignals } from '@preact/signals-react/runtime';
import { AudioServiceContext } from '../audio/useAudioService';
import type { TrackId } from '../tracks/types';

export function useTranscriptionService() {
  useSignals();
  const service = useContext(AudioServiceContext).transcriptionService;

  return {
    // Getters, so that only what is read is subscribed to.
    get transcriptions() {
      return service.signals.transcriptions.value;
    },
    get downloadProgress() {
      return service.signals.downloadProgress.value;
    },
    transcribe: (trackId: TrackId, audioBuffer: AudioBuffer) =>
      service.transcribe(trackId, audioBuffer),
  };
}
