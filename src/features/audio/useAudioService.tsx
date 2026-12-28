import { createContext, useContext } from 'react';
import AudioService from './AudioService';

export const AudioServiceContext = createContext<AudioService>(
  AudioService.getInstance(),
);

export const useAudioService = (): AudioService => {
  return useContext(AudioServiceContext);
};
