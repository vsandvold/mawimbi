// PlaybackService — owns the playback state machine and Tone.js transport.
//
// State machine: stopped → playing ⇄ paused → stopped
//
// Encapsulates the Tone.js transport so the rest of the app interacts
// with playback through signals and service methods, never directly
// with the audio engine.

import { computed, signal, type ReadonlySignal } from '@preact/signals-react';
import { startTransport, type StartableTransport } from './startTransport';

export type PlaybackState = 'stopped' | 'playing' | 'paused';

type Transport = StartableTransport & {
  stop: () => void;
  pause: () => void;
  on: (event: 'loopStart', callback: () => void) => void;
  seconds: number;
  state: string;
  loop: boolean;
  loopStart: unknown;
  loopEnd: unknown;
};

/** Tone counts in ticks, 2.6 ms each, and may begin a loop that much early. */
const ROUNDING_S = 0.01;

/** In seconds of the song. */
export type Loop = { start: number; end: number };

class PlaybackService {
  // --- Private signals (only the service writes these) ---

  private readonly _playbackState = signal<PlaybackState>('stopped');
  private readonly _transportTime = signal(0);
  private readonly _totalTime = signal(0);
  private readonly _isPlaying: ReadonlySignal<boolean>;

  // Monotonic counter bumped by every explicit state *transition* — play(),
  // pause(), and stop() bump it only when they actually change state, not on
  // a guarded no-op (e.g. pause() while already paused); rewind() and
  // seekTo() have no such guard and always bump, since every call is a real
  // command. Never bumped by engine-driven updates (setTransportTime, the
  // internal stopAtEndOfTimeline). The "no-op doesn't bump" rule matters
  // because play()/pause() are also called as incidental cleanup elsewhere
  // (e.g. cancelling a count-in, RecordingService's overdub lifecycle) where
  // playback may already be in the target state — bumping there too would
  // spuriously cancel an unrelated armed follow-up. Lets a caller that armed
  // a delayed follow-up action (the timeline's auto-resume after a debounced
  // seek, issue #475) detect whether an explicit command intervened before
  // that follow-up fires, by comparing epoch snapshots. Nothing renders from
  // it, so a plain field is enough — no signal.
  private _commandEpoch = 0;

  // --- Narrow channel for reactive consumers (hooks) ---

  readonly signals: {
    readonly playbackState: ReadonlySignal<PlaybackState>;
    readonly transportTime: ReadonlySignal<number>;
    readonly totalTime: ReadonlySignal<number>;
    readonly isPlaying: ReadonlySignal<boolean>;
  };

  private transport: Transport;
  /** Seconds from being played to being heard. See `getHeardTime`. */
  readonly getOutputDelay: () => number;
  // Where the sound now playing began. Nothing before it is ever heard.
  private playedFrom = 0;
  private loop: Loop | null = null;
  /** Whether what was heard before the start of the loop was its end. */
  private hasLooped = false;

  constructor(transport: Transport, getOutputDelay: () => number = () => 0) {
    this.transport = transport;
    this.getOutputDelay = getOutputDelay;
    transport.on('loopStart', () => {
      this.hasLooped = true;
      this.playedFrom = this.loop?.start ?? 0;
    });
    this._isPlaying = computed(() => this._playbackState.value === 'playing');
    this.signals = {
      playbackState: this._playbackState,
      transportTime: this._transportTime,
      totalTime: this._totalTime,
      isPlaying: this._isPlaying,
    };
  }

  // --- Plain getters for non-reactive consumers (tests, workflows) ---

  get playbackState(): PlaybackState {
    return this._playbackState.value;
  }

  get transportTime(): number {
    return this._transportTime.value;
  }

  get totalTime(): number {
    return this._totalTime.value;
  }

  get isPlaying(): boolean {
    return this._isPlaying.value;
  }

  get commandEpoch(): number {
    return this._commandEpoch;
  }

  // --- Setters for values that external code needs to update ---

  setTransportTime(time: number): void {
    this._transportTime.value = time;
    if (this._playbackState.value === 'playing' && this.isAtEndOfTimeline()) {
      this.stopAtEndOfTimeline();
    }
  }

  setTotalTime(time: number): void {
    this._totalTime.value = time;
  }

  // --- State machine transitions (with integrated transport control) ---

  play(): void {
    const state = this._playbackState.value;
    if (state === 'playing') return;
    this.bumpCommandEpoch();

    if (state === 'stopped' && this.isAtEndOfTimeline()) {
      this._transportTime.value = 0;
      this.transport.seconds = 0;
    }

    this.playedFrom = this.getEngineTime();
    this.hasLooped = false;
    this._playbackState.value = 'playing';
    // Skip starting the transport if it is already running.  During
    // recording, startOverdubRecording() starts the transport before
    // play() is called so the recording start time is captured at the
    // correct position.  Calling transport.start() again would restart
    // the clock and shift the recording alignment.
    if (this.transport.state !== 'started') {
      startTransport(this.transport);
    }
  }

  pause(): void {
    if (this._playbackState.value !== 'playing') return;
    this.bumpCommandEpoch();
    const heardTime = this.getHeardTime();
    // Before the state, which moves the picture to this time.
    this._transportTime.value = heardTime;
    this._playbackState.value = 'paused';
    this.transport.pause();
    // What was scheduled but not heard yet is played again, and what is under
    // the beam is what was heard last.
    this.transport.seconds = heardTime;
  }

  stop(): void {
    if (this._playbackState.value === 'stopped') return;
    this.bumpCommandEpoch();
    this._playbackState.value = 'stopped';
    this.transport.stop();
  }

  togglePlayback(): void {
    if (this._playbackState.value === 'playing') {
      this.pause();
    } else {
      this.play();
    }
  }

  rewind(): void {
    this.bumpCommandEpoch();
    this.transport.stop();
    this.transport.seconds = 0;
    this._playbackState.value = 'stopped';
    this._transportTime.value = 0;
  }

  seekTo(time: number): void {
    this.bumpCommandEpoch();
    this._transportTime.value = time;
    this.setEngineTime(time);
  }

  /**
   * Plays this part again and again, until `null` or a seek to somewhere else.
   * What plays outside of it goes to its start at once.
   */
  setLoop(loop: Loop | null): void {
    if (loop?.start === this.loop?.start && loop?.end === this.loop?.end) {
      return;
    }
    const position = this.getEngineTime();
    this.loop = null;
    this.hasLooped = false;
    this.transport.loop = false;
    if (!loop) {
      this.playedFrom = Math.min(this.playedFrom, position);
      return;
    }
    if (!isInside(loop, position)) this.seekTo(loop.start);
    this.loop = loop;
    this.transport.loopStart = loop.start;
    this.transport.loopEnd = loop.end;
    this.transport.loop = true;
  }

  get isLooping(): boolean {
    return this.loop !== null;
  }

  // --- Engine access ---

  getEngineTime(): number {
    // Tone adds up fractions, so after a stop it can read just below zero.
    const position = Math.max(0, this.transport.seconds);
    if (!this.loop || !this.isPlaying || position < this.loop.end) {
      return position;
    }
    // Tone goes back only the next time that its timer runs.
    const { start, end } = this.loop;
    return start + ((position - end) % (end - start));
  }

  setEngineTime(time: number): void {
    if (this.loop && !isInside(this.loop, time)) this.setLoop(null);
    this.hasLooped = false;
    this.playedFrom = time;
    this.transport.seconds = time;
  }

  /**
   * The position being heard right now (spec 010, milestone 3). While playing
   * it trails `getEngineTime()`: Tone schedules ahead, and the hardware adds
   * its own delay. What strikes the ear and what strikes the beam must be the
   * same moment. Stopped or paused, there is no delay to account for.
   */
  getHeardTime(): number {
    const position = this.getEngineTime();
    if (!this.isPlaying) return position;
    const played = position - this.getOutputDelay();
    if (this.loop && this.hasLooped && played < this.loop.start) {
      // The end of the last time is still on its way to the speaker.
      const { start, end } = this.loop;
      return Math.max(start, end - (start - played));
    }
    const heard = Math.max(this.playedFrom, played);
    // A take that ends has put the position back to where it began, which is
    // just before `playedFrom`.
    return Math.min(position, heard);
  }

  // --- Derived queries ---

  isPaused(): boolean {
    return this._playbackState.value === 'paused';
  }

  isStopped(): boolean {
    return this._playbackState.value === 'stopped';
  }

  // --- Reset (used in tests and when navigating away) ---

  reset(): void {
    this.setLoop(null);
    this._playbackState.value = 'stopped';
    this._transportTime.value = 0;
    this._totalTime.value = 0;
    this._commandEpoch = 0;
  }

  private bumpCommandEpoch(): void {
    this._commandEpoch += 1;
  }

  // Stops playback at the end of the timeline without rewinding.
  // Uses transport.pause() instead of transport.stop() to preserve
  // the current position, so the timeline stays at the end. Deliberately
  // does not bump the command epoch: an armed scrub auto-resume (issue #475)
  // should still fire after this, restarting playback from 0 via play()'s
  // own end-of-timeline check — the least-surprise outcome (spec 002, Open
  // questions) rather than silently swallowing the resume.
  private stopAtEndOfTimeline(): void {
    this._playbackState.value = 'stopped';
    this.transport.pause();
  }

  // Raw numeric comparison, not toFixed(1) string equality: a frame that
  // steps over the 0.1s rounding bucket (e.g. transportTime 10.06 vs
  // totalTime 10.0 — "10.1" !== "10.0") could miss the end entirely.
  private isAtEndOfTimeline(): boolean {
    return (
      this._totalTime.value > 0 &&
      this._transportTime.value >= this._totalTime.value
    );
  }
}

function isInside({ start, end }: Loop, time: number): boolean {
  return time >= start - ROUNDING_S && time < end;
}

export default PlaybackService;
