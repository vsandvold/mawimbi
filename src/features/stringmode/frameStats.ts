// How String mode runs on the device it runs on (spec 010, performance
// budget). Read by a line in the log overlay, because a phone has no devtools.

/** A 60 Hz frame is 16.7 ms. Longer than this, the next one was missed. */
export const LATE_FRAME_MS = 21;
/** Longer than this is a pause, not a frame. */
const PAUSE_MS = 1000;
const SCRIPT_SAMPLES = 240;

export type FrameSummary = {
  frames: number;
  onTimePercent: number;
  longestMs: number;
  scriptMs: number;
  scale: number;
};

class FrameStats {
  private frames = 0;
  private late = 0;
  private longest = 0;
  private script = new Float64Array(SCRIPT_SAMPLES);
  private scale = 0;

  add(gapMs: number, scriptMs: number, scale: number): void {
    if (gapMs > PAUSE_MS) return;
    this.script[this.frames % SCRIPT_SAMPLES] = scriptMs;
    this.frames++;
    if (gapMs > LATE_FRAME_MS) this.late++;
    this.longest = Math.max(this.longest, gapMs);
    this.scale = scale;
  }

  reset(): void {
    this.frames = 0;
    this.late = 0;
    this.longest = 0;
  }

  /** Null until something was drawn while playing. */
  read(): FrameSummary | null {
    if (this.frames === 0) return null;
    const recent = this.script.slice(0, Math.min(this.frames, SCRIPT_SAMPLES));
    recent.sort();
    return {
      frames: this.frames,
      onTimePercent: 100 * (1 - this.late / this.frames),
      longestMs: this.longest,
      scriptMs: recent[Math.floor(recent.length / 2)],
      scale: this.scale,
    };
  }
}

export const frameStats = new FrameStats();

export function formatFrameSummary(summary: FrameSummary): string {
  const { frames, onTimePercent, longestMs, scriptMs, scale } = summary;
  return [
    `Frames on time ${onTimePercent.toFixed(1)} % of ${frames}`,
    `longest ${longestMs.toFixed(0)} ms`,
    `script ${scriptMs.toFixed(2)} ms`,
    `DPR ${scale}`,
  ].join(' · ');
}
