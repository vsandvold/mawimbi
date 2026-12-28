import { useEffect, useState } from 'react';
import type AudioService from './AudioService';
import { formatDropouts } from './dropouts';
import { useAudioService } from './useAudioService';

const REFRESH_MS = 1000;
const BYTES_PER_MB = 1e6;

/**
 * Dropouts, and the memory that decoded sound takes, for the log overlay.
 * Mounted only while that is open.
 */
const SoundStatsLine = () => {
  const audioService = useAudioService();
  const [text, setText] = useState(() => describeSound(audioService));
  useEffect(() => {
    const refresh = setInterval(
      () => setText(describeSound(audioService)),
      REFRESH_MS,
    );
    return () => clearInterval(refresh);
  }, [audioService]);
  return <div className="log-overlay-status">{text}</div>;
};

function describeSound(audioService: AudioService): string {
  const megabytes = audioService.trackService.getSoundBytes() / BYTES_PER_MB;
  return [
    formatDropouts(audioService.getDropouts()),
    `tracks take ${megabytes.toFixed(0)} MB of memory`,
  ].join(' · ');
}

export default SoundStatsLine;
