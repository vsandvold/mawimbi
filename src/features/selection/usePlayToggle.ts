import { flushSync } from 'react-dom';
import { usePlaybackService } from '../playback/usePlaybackService';
import { getPartPlayer } from './partPlayer';

/** Play and pause, by whatever means the user asks for it. */
export function usePlayToggle(): () => void {
  const playback = usePlaybackService();
  const toggle = () => {
    const player = getPartPlayer();
    if (playback.isPlaying) {
      playback.pause();
      player?.onPause();
    } else if (!player?.play()) {
      playback.play();
    }
  };
  // The position, a signal, would be drawn before the state that says what
  // stays selected there.
  return () => flushSync(toggle);
}
