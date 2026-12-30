import { type FocusStop, WHOLE_MIX } from '../selection/trackInFocus';
import { type Backdrop } from './flowRenderer';
import { type FlowScene } from './FlowScene';
import { type Rgb, type StagePalette } from './stagePalette';
import { oklchToRgb } from './trackLook';

/** From one colour to the next, as long as `TrackLight` takes. */
const FADE_MS = 240;

/**
 * The background in the colour of the track in focus, while a drawer is open:
 * a little left of the beam, more right of it. The whole mix has no colour, so
 * it is grey. Without a drawer the background is plain.
 */
export class TrackTint {
  /** How much of each colour there is, together 0 to 1. */
  private weights = new Map<FocusStop, number>();
  private goal: FocusStop | null = null;
  private isAtGoal = true;
  private isFollowing = false;
  private lastAt = 0;
  /** The colours that the background was made of last. */
  private tinted: StagePalette | null = null;

  constructor(
    private readonly scene: FlowScene,
    private readonly isReduced: () => boolean,
  ) {}

  /** Under the finger, part of the way from one track to its neighbour. */
  follow(from: FocusStop, to: FocusStop | null, progress: number): void {
    const share = to === null ? 0 : progress;
    this.weights = new Map([[from, 1 - share]]);
    if (to !== null) this.weights.set(to, share);
    this.isFollowing = true;
    this.isAtGoal = false;
    this.apply();
  }

  letGo(): void {
    this.isFollowing = false;
  }

  /** Runs before each frame, with what is in focus, or null for no tint. */
  update(goal: FocusStop | null, now = performance.now()): void {
    const step = this.isReduced() ? 1 : (now - this.lastAt) / FADE_MS;
    this.lastAt = now;
    if (goal === null) this.letGo();
    const hasTheme = this.tinted === this.scene.palette;
    if (this.isFollowing || (this.isAtGoal && goal === this.goal && hasTheme)) {
      return;
    }
    this.goal = goal;
    if (goal !== null && !this.weights.has(goal)) this.weights.set(goal, 0);
    for (const [stop, weight] of this.weights) {
      const next =
        stop === goal ? Math.min(1, weight + step) : Math.max(0, weight - step);
      if (next === 0 && stop !== goal) this.weights.delete(stop);
      else this.weights.set(stop, next);
    }
    this.isAtGoal =
      goal === null
        ? this.weights.size === 0
        : this.weights.size === 1 && this.weights.get(goal) === 1;
    this.apply();
  }

  private apply(): void {
    const { tint } = this.scene.palette;
    this.tinted = this.scene.palette;
    const isPlain = this.weights.size === 0;
    this.scene.setBackdrop(
      isPlain
        ? null
        : { left: this.mix(tint.left), right: this.mix(tint.right) },
    );
  }

  private mix({
    lightness,
    chroma,
  }: StagePalette['tint']['left']): Backdrop['left'] {
    const { ground } = this.scene.palette;
    const mixed: Rgb = [...ground];
    for (const [stop, weight] of this.weights) {
      const hue =
        stop === WHOLE_MIX ? undefined : this.scene.getTrack(stop)?.hue;
      const colour = oklchToRgb(
        lightness,
        hue === undefined ? 0 : chroma,
        hue ?? 0,
      );
      colour.forEach((value, i) => {
        mixed[i] += (value - ground[i]) * weight;
      });
    }
    return mixed;
  }
}
