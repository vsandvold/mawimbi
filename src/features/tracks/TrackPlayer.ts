// TrackPlayer — plays the clips of a track on the transport, and lets the
// sound and the clips be exchanged while they play. What is connected to
// `output` stays, so volume, mute and effects cannot get lost on the way (#212).

import * as Tone from 'tone';
import { type Clip } from './clips';
import {
  playClips,
  SCHEDULE_INTERVAL_SECONDS,
  type ClipPlayback,
} from './playClips';

/**
 * What is to begin sooner than this may miss the next piece of sound that the
 * browser computes, and then its first clip would be late but not the others.
 */
const MIN_NOTICE_SECONDS = 0.01;

class TrackPlayer {
  readonly output = new Tone.Gain();
  private readonly transport = Tone.getTransport();
  private readonly context = Tone.getContext();
  private sound: AudioBuffer | null = null;
  private playback: ClipPlayback | null = null;
  private timer: number | null = null;

  constructor(private clips: Clip[]) {
    this.transport.on('start', this.handleStart);
    this.transport.on('stop', this.stop);
    this.transport.on('pause', this.stop);
  }

  setSound(audioBuffer: AudioBuffer): void {
    this.sound = audioBuffer;
    this.update();
  }

  setClips(clips: Clip[]): void {
    this.clips = clips;
    this.update();
  }

  dispose(): void {
    this.transport.off('start', this.handleStart);
    this.transport.off('stop', this.stop);
    this.transport.off('pause', this.stop);
    this.stop(this.context.now());
    this.output.dispose();
  }

  private update(): void {
    if (!this.sound) return;
    const now = this.context.now();
    if (this.playback) {
      this.playback.exchange(this.sound, this.clips, now);
    } else if (this.transport.state === 'started') {
      // Tells of a start a moment after it. If that is still to come, it
      // replaces this one.
      this.play(now, this.transport.getSecondsAtTime(now));
    }
  }

  private readonly handleStart = (time: number, position: number): void => {
    this.stop(time);
    // On a busy page this can come too late. Then all clips begin later alike.
    const earliest = this.context.immediate() + MIN_NOTICE_SECONDS;
    this.play(Math.max(time, earliest), position);
  };

  private play(when: number, position: number): void {
    if (!this.sound) return;
    const playback = playClips(
      this.context,
      this.sound,
      this.clips,
      this.output,
      position,
      when,
    );
    this.playback = playback;
    this.timer = this.context.setInterval(
      () => playback.schedule(this.context.now()),
      SCHEDULE_INTERVAL_SECONDS,
    );
  }

  private readonly stop = (time: number): void => {
    this.playback?.stop(time);
    this.playback = null;
    if (this.timer !== null) this.context.clearInterval(this.timer);
    this.timer = null;
  };
}

export default TrackPlayer;
