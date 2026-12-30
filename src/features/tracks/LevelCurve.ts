// LevelCurve — the level of a track or of the mix over the song, on the
// transport (spec 015, decision 2). Nothing else may write to these gains:
// volume, mute and solo have nodes of their own.

import * as Tone from 'tone';
import { type CurvePoint } from './curves';
import LevelPlayback from './LevelPlayback';
import { SCHEDULE_INTERVAL_SECONDS } from './playClips';

const FULL_LEVEL = 1;

class LevelCurve {
  private readonly transport = Tone.getTransport();
  private readonly context = Tone.getContext();
  private points: readonly CurvePoint[] = [];
  private playback: LevelPlayback | null = null;
  private timer: number | null = null;
  private latestStart = -Infinity;
  /** While nothing plays, also what is left of the echoes keeps its level. */
  private getHeldLevel: (time: number) => number = () => FULL_LEVEL;

  constructor(private readonly gains: readonly Tone.Gain[]) {
    this.transport.on('start', this.handleStart);
    this.transport.on('loopStart', this.play);
    this.transport.on('stop', this.stop);
    this.transport.on('pause', this.stop);
  }

  /** Those of the browser, because Tone keeps a list of all changes. */
  private get params(): AudioParam[] {
    return this.gains.map(({ input }) => input.gain);
  }

  setPoints(points: readonly CurvePoint[]): void {
    if (points.length === 0 && this.points.length === 0) return;
    this.points = points;
    const now = this.context.now();
    if (this.transport.state === 'started') {
      this.play(now, this.transport.getSecondsAtTime(now));
    } else if (points.length === 0) {
      this.open();
    }
  }

  /** For a sound beside the song, which has to be heard in a fade as well. */
  open(): void {
    if (this.playback || this.getHeldLevel(0) === FULL_LEVEL) return;
    new LevelPlayback(
      this.params,
      [],
      0,
      this.context.immediate(),
      this.getHeldLevel,
    );
    this.getHeldLevel = () => FULL_LEVEL;
  }

  dispose(): void {
    this.transport.off('start', this.handleStart);
    this.transport.off('loopStart', this.play);
    this.transport.off('stop', this.stop);
    this.transport.off('pause', this.stop);
    this.clearTimer();
  }

  private readonly handleStart = (time: number, position: number): void => {
    // Known already, see `startTransport`.
    if (time <= this.latestStart) return;
    this.latestStart = time;
    this.play(time, position);
  };

  private readonly play = (when: number, position: number): void => {
    const isPlain =
      this.points.length === 0 && this.getHeldLevel(when) === FULL_LEVEL;
    if (isPlain && !this.playback) return;
    this.clearTimer();
    const playback = new LevelPlayback(
      this.params,
      this.points,
      position,
      when,
      this.playback?.getLevel ?? this.getHeldLevel,
    );
    this.playback = playback;
    this.timer = this.context.setInterval(
      () => playback.schedule(this.context.now()),
      SCHEDULE_INTERVAL_SECONDS,
    );
  };

  private readonly stop = (time: number): void => {
    if (!this.playback) return;
    this.clearTimer();
    this.playback.stop(time);
    const level = this.playback.getLevel(time);
    this.getHeldLevel = () => level;
    this.playback = null;
  };

  private clearTimer(): void {
    if (this.timer !== null) this.context.clearInterval(this.timer);
    this.timer = null;
  }
}

export default LevelCurve;
