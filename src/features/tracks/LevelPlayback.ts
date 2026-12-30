// Lets a level follow its curve, live and in the export (spec 015, decision 2).
//
// Only what comes in the next seconds is scheduled, as with clips: a browser
// goes through all changes of a parameter that are still to come.

import { type CurvePoint, getLevelAt, JUMP_SECONDS } from './curves';
import { SCHEDULE_AHEAD_SECONDS } from './playClips';

class LevelPlayback {
  /** The point that is scheduled next. */
  private next: number;
  private scheduledUntil: number;
  private lastLevel: number;

  /** So that `position` in the song is at `when`, a time of the context. */
  constructor(
    private readonly params: readonly AudioParam[],
    private readonly points: readonly CurvePoint[],
    private readonly position: number,
    private readonly when: number,
    /** The level until then, or `null` if nothing was heard before. */
    getLevelBefore: ((time: number) => number) | null = null,
  ) {
    const level = getLevelAt(points, position);
    if (getLevelBefore) {
      const from = when - JUMP_SECONDS;
      this.cancel(from);
      this.ramp(getLevelBefore(from), from);
      this.ramp(level, when);
    } else {
      // The event alone can take effect a sample late.
      for (const param of params) param.value = level;
      this.set(level, when);
    }
    this.lastLevel = level;
    this.scheduledUntil = when;
    const next = points.findIndex(({ time }) => time > position);
    this.next = next === -1 ? points.length : next;
    this.schedule(when);
  }

  /** Never, see `schedule`. */
  readonly isScheduled = false;

  schedule(now: number, until = now + SCHEDULE_AHEAD_SECONDS): void {
    while (this.next < this.points.length && this.scheduledUntil < until) {
      const { time, level } = this.points[this.next++];
      const at = this.when + time - this.position;
      // A browser works out a ramp for every sample, also a level one.
      if (level === this.lastLevel) this.set(level, at);
      else this.ramp(level, at);
      this.lastLevel = level;
      this.scheduledUntil = at;
    }
    // Chromium forgets a change that ended while nothing played into the node,
    // and the level stays where it was before. Not while another one is still
    // to come.
    if (this.scheduledUntil < until && Number.isFinite(until)) {
      this.set(this.lastLevel, until);
      this.scheduledUntil = until;
    }
  }

  readonly getLevel = (time: number): number =>
    getLevelAt(this.points, this.position + time - this.when);

  /** Stays at the level that it has then. */
  stop(when: number): void {
    this.cancel(when);
    // Without this, a ramp under way would go back to where it began.
    this.ramp(this.getLevel(when), when);
  }

  private cancel(when: number): void {
    for (const param of this.params) {
      param.cancelScheduledValues(Math.max(0, when));
    }
  }

  private ramp(level: number, when: number): void {
    for (const param of this.params) {
      param.linearRampToValueAtTime(level, Math.max(0, when));
    }
  }

  private set(level: number, when: number): void {
    for (const param of this.params) param.setValueAtTime(level, when);
  }
}

export default LevelPlayback;
