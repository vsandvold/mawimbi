import { type TrackId } from '../tracks/types';
import { type FlowLayer } from './flowRenderer';
import { RESTING_LINES, type TrackLines } from './trackLines';

/** How a track is shown. Changes with the mixer, never with playback. */
export type SceneTrack = {
  hue: number;
  gain: number;
  opacity: number;
  lane: number;
  laneCount: number;
};

/**
 * What there is to draw: the tracks as the mixer shows them, joined with the
 * lines built from their sound. Holds no React state, because it is read on
 * every frame.
 */
export class FlowScene {
  /** Grows with every change, so a frame can tell whether to draw. */
  version = 0;
  /** Where the beats are, in seconds, ascending. */
  beats: readonly number[] = [];

  private tracks = new Map<TrackId, SceneTrack>();
  private lines = new Map<TrackId, TrackLines>();
  private cache: { version: number; layers: FlowLayer[] } | null = null;

  setTrack(trackId: TrackId, track: SceneTrack): void {
    this.tracks.set(trackId, track);
    this.version++;
  }

  setLines(trackId: TrackId, lines: TrackLines): void {
    this.lines.set(trackId, lines);
    this.version++;
  }

  setBeats(beats: readonly number[]): void {
    this.beats = beats;
    this.version++;
  }

  removeTrack(trackId: TrackId): void {
    this.tracks.delete(trackId);
    this.lines.delete(trackId);
    this.version++;
  }

  // Tracks blend with `screen`, which gives the same light in any order, so
  // lifting a track is a matter of opacity alone.
  get layers(): readonly FlowLayer[] {
    if (this.cache?.version !== this.version) {
      const inLaneOrder = [...this.tracks].sort(
        ([, a], [, b]) => a.lane - b.lane,
      );
      this.cache = {
        version: this.version,
        layers: inLaneOrder.flatMap(([trackId, track]) =>
          toLayers(track, this.lines.get(trackId) ?? RESTING_LINES),
        ),
      };
    }
    return this.cache.layers;
  }
}

function toLayers(
  { gain, ...track }: SceneTrack,
  { parts, startTime, laneLow, laneHigh }: TrackLines,
): FlowLayer[] {
  return parts.map(({ line, kind, share }) => ({
    ...track,
    line,
    kind,
    startTime,
    gain: gain * share,
    laneLow,
    laneHigh,
  }));
}
