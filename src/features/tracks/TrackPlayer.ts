// TrackPlayer — plays the clips of a track on the transport, and lets the
// sound and the clips be exchanged while they play. What is connected to
// `output` stays, so volume, mute and effects cannot get lost on the way (#212).

import * as Tone from 'tone';
import { type Clip } from './clips';
import {
  NO_SENDS,
  playClips,
  SCHEDULE_INTERVAL_SECONDS,
  type ClipPlayback,
  type ClipSends,
  type ClipSound,
} from './playClips';
import { type NoteSound, soundNote } from './soundNote';

/** What a browser computes at a time. */
const RENDER_QUANTUM_SAMPLES = 128;
/** Doubled each time that it was not enough. */
const FIRST_NOTICE_SECONDS = 0.01;
/** Longer than any change of volume or of an effect takes. */
const HOLD_SECONDS = 1;
const MS_PER_SECOND = 1000;

class TrackPlayer {
  private readonly transport = Tone.getTransport();
  private readonly context = Tone.getContext();
  private sound: ClipSound | null = null;
  private clips: Clip[] = [];
  private playback: ClipPlayback | null = null;
  private timer: number | null = null;
  private isResting = false;
  private playedFrom = 0;
  private latestStart = -Infinity;
  private hold: ConstantSourceNode | null = null;
  private stopNote: (() => void) | null = null;
  private holdTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    readonly output = new Tone.Gain(),
    private readonly sends: ClipSends = NO_SENDS,
  ) {
    this.transport.on('start', this.handleStart);
    this.transport.on('loopStart', this.handleLoop);
    this.transport.on('stop', this.stop);
    this.transport.on('pause', this.stop);
  }

  /** Silent until the first call. */
  setSound(sound: ClipSound, clips: Clip[]): void {
    this.sound = sound;
    this.clips = clips;
    this.update();
  }

  /** Beside the transport, which should not be running. Replaces the last. */
  soundNote(note: NoteSound): void {
    if (!this.sound || this.isResting) return;
    this.stopNote?.();
    const { recording } = this.sound;
    this.stopNote = soundNote(this.context, recording, note, this.output);
  }

  /** Plays nothing until `wake`, whatever the transport does. */
  rest(): void {
    this.isResting = true;
    this.stop(this.context.now());
  }

  /** Joins in where the transport is. */
  wake(): void {
    this.isResting = false;
    this.update();
  }

  /**
   * To be called with every change of volume, mute or an effect. It takes
   * effect a moment later, and would be lost if `output` fell idle before.
   */
  awaitChange(): void {
    if (this.hold && !this.playback) this.releaseOutputLater();
  }

  dispose(): void {
    this.transport.off('start', this.handleStart);
    this.transport.off('loopStart', this.handleLoop);
    this.transport.off('stop', this.stop);
    this.transport.off('pause', this.stop);
    this.stop(this.context.now());
    this.stopNote?.();
    this.releaseOutput();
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
    // Known already, see `startTransport`, or outdated by a seek since.
    if (time <= this.latestStart) return;
    this.stop(time);
    this.begin(time, position);
  };

  /** The end of the loop gives way to its start, which nothing softens. */
  private readonly handleLoop = (time: number, position: number): void => {
    this.playback?.fadeAway(time);
    this.stop(time);
    this.begin(time, position);
  };

  private begin(time: number, position: number): void {
    this.latestStart = time;
    this.play(time, position);
    // On a busy page this can come too late. The first clips are then late,
    // but not those that follow, nor other tracks. So it joins in later, where
    // the transport is by then.
    let notice = FIRST_NOTICE_SECONDS;
    while (this.isTooLate()) {
      this.stop(0);
      const when = this.context.immediate() + notice;
      this.play(when, position + when - time);
      notice *= 2;
    }
  }

  /** Also when the browser is at work on the moment that it begins. */
  private isTooLate(): boolean {
    const quantum = RENDER_QUANTUM_SAMPLES / this.context.sampleRate;
    return this.context.immediate() + quantum >= this.playedFrom;
  }

  private play(when: number, position: number): void {
    this.playedFrom = when;
    if (!this.sound || this.isResting) return;
    this.holdOutput();
    const playback = playClips(
      this.context,
      this.sound,
      this.clips,
      this.output,
      position,
      when,
      this.sends,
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
    this.releaseOutputLater();
  };

  /**
   * Without anything connected, a browser no longer works on what follows. A
   * change of volume that was under way would stay where it was for good, when
   * a track pauses or between two clips. So silence is played along.
   */
  private holdOutput(): void {
    clearTimeout(this.holdTimer);
    if (this.hold) return;
    this.hold = this.context.createConstantSource();
    this.hold.offset.value = 0;
    Tone.connect(this.hold, this.output);
    this.hold.start();
  }

  private releaseOutputLater(): void {
    clearTimeout(this.holdTimer);
    this.holdTimer = setTimeout(
      () => this.releaseOutput(),
      HOLD_SECONDS * MS_PER_SECOND,
    );
  }

  private releaseOutput(): void {
    clearTimeout(this.holdTimer);
    this.hold?.stop();
    this.hold?.disconnect();
    this.hold = null;
  }
}

export default TrackPlayer;
