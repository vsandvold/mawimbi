import { type FocusStop, WHOLE_MIX } from '../selection/trackInFocus';
import { type FlowScene } from './FlowScene';

const LIT = 0.9;
const DIMMED = 0.3;
/** From one track to the next once the finger has let go. */
const SETTLE_MS = 240;
/** Long enough to see where one is, before all look as before. */
const LINGER_MS = 700;
/** The first movement already shows what is about to happen. */
const FIRST_LIGHT = 4;

type Target = { stop: FocusStop; until: number };

/**
 * The light that goes from track to track with a swipe (spec 013, N6). At rest
 * it is gone, and every track looks as the mixer has it.
 */
export class TrackLight {
  /** How much of the light is on each track, 0 to 1. The mix has all of them. */
  private weights = new Map<FocusStop, number>();
  /** How much there is of it at all, 0 to 1. */
  private amount = 0;
  private target: Target | null = null;
  private lastAt = 0;

  constructor(
    private readonly scene: FlowScene,
    private readonly isReduced: () => boolean,
  ) {}

  /** Under the finger, part of the way from one track to its neighbour. */
  follow(from: FocusStop, to: FocusStop | null, progress: number): void {
    const share = to === null ? 0 : progress;
    this.target = null;
    this.weights = new Map([[from, 1 - share]]);
    if (to !== null) this.weights.set(to, share);
    this.amount = Math.min(1, progress * FIRST_LIGHT);
    this.apply();
  }

  /** Goes the rest of the way by itself, stays a moment, and fades. */
  settleOn(stop: FocusStop, now = performance.now()): void {
    this.target = { stop, until: now + SETTLE_MS + LINGER_MS };
    this.lastAt = now;
  }

  /** Runs before each frame. */
  update(now = performance.now()): void {
    if (!this.target) return;
    const { stop, until } = this.target;
    const step = this.isReduced() ? 1 : (now - this.lastAt) / SETTLE_MS;
    this.lastAt = now;
    for (const id of new Set<FocusStop>([...this.weights.keys(), stop])) {
      const goal = id === stop ? 1 : 0;
      this.weights.set(id, approach(this.weights.get(id) ?? 0, goal, step));
    }
    this.amount = approach(this.amount, now < until ? 1 : 0, step);
    if (this.amount === 0) {
      this.target = null;
      this.weights.clear();
      this.scene.setLight(null);
    } else {
      this.apply();
    }
  }

  private apply(): void {
    const { amount, weights } = this;
    this.scene.setLight((trackId, opacity) => {
      const own = weights.get(trackId) ?? 0;
      const weight = Math.min(1, own + (weights.get(WHOLE_MIX) ?? 0));
      const dimmed = Math.min(opacity, DIMMED);
      const lit = dimmed + (LIT - dimmed) * weight;
      return opacity + (lit - opacity) * amount;
    });
  }
}

function approach(value: number, goal: number, step: number): number {
  return goal > value
    ? Math.min(goal, value + step)
    : Math.max(goal, value - step);
}
