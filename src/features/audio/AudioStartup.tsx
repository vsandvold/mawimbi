import { useEffect, useRef } from 'react';
import AudioService from './AudioService';
import useMessage from '../../shared/message';

const AudioStartup = () => {
  const message = useMessage();
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    AudioService.startAudio()
      .then(() => console.log('audio is ready'))
      .catch(() => {
        message('Could not start the sound', {
          type: 'error',
          key: 'audio-startup',
        });
      });
  }, [message]);

  return null;
};

export default AudioStartup;
