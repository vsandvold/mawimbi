import { type TrackId } from '../tracks/types';
import {
  type Backdrop,
  type FlowLayer,
  type FlowSelection,
} from './flowRenderer';
import { DARK_STAGE, type StagePalette } from './stagePalette';
import { RESTING_LINES, type TrackLines } from './trackLines';

/** How a track is shown. Changes with the mixer, never with playback. */
export type SceneTrack = {
  hue: number;
  gain: number;
  opacity: number;
  lane: number;
  laneCount: number;
};

/** Another opacity than the one at rest, for as long as it lasts. */
export type SceneLight = (trackId: TrackId, opacity: number) => number;

/**
 * What there is to draw: the tracks as the mixer shows them, joined with the
 * lines built from their sound. Holds no React state, because it is read on
 * every frame.
 */
export class FlowScene {
  /** Grows with every change, so a frame can tell whether to draw. */
  version = 0;
  /** Grows only when the tracks themselves change, not the light on them. */
  contentVersion = 0;
  /** Where the beats are, in seconds, ascending. */
  beats: readonly number[] = [];

  private tracks = new Map<TrackId, SceneTrack>();
  private lines = new Map<TrackId, TrackLines>();
  private cache: { version: number; layers: FlowLayer[] } | null = null;
  private light: SceneLight | null = null;
  private _selection: FlowSelection | null = null;
  private _backdrop: Backdrop | null = null;
  private _palette = DARK_STAGE;

  setTrack(trackId: TrackId, track: SceneTrack): void {
    this.tracks.set(trackId, track);
    this.contentChanged();
  }

  setLines(trackId: TrackId, lines: TrackLines): void {
    this.lines.set(trackId, lines);
    this.contentChanged();
  }

  setBeats(beats: readonly number[]): void {
    this.beats = beats;
    this.version++;
  }

  removeTrack(trackId: TrackId): void {
    this.tracks.delete(trackId);
    this.lines.delete(trackId);
    this.contentChanged();
  }

  /** Runs per frame while the light changes. */
  setLight(light: SceneLight | null): void {
    if (light === null && this.light === null) return;
    this.light = light;
    this.version++;
  }

  get selection(): FlowSelection | null {
    return this._selection;
  }

  setSelection(selection: FlowSelection | null): void {
    if (selection === this._selection) return;
    this._selection = selection;
    this.version++;
  }

  /** The colours of the theme. */
  get palette(): StagePalette {
    return this._palette;
  }

  /** Also for the song strip, so it counts as other content. */
  setPalette(palette: StagePalette): void {
    if (palette === this._palette) return;
    this._palette = palette;
    this.contentChanged();
  }

  /** The tint of the background, or null while there is none. */
  get backdrop(): Backdrop | null {
    return this._backdrop;
  }

  setBackdrop(backdrop: Backdrop | null): void {
    if (backdrop === this._backdrop) return;
    this._backdrop = backdrop;
    this.version++;
  }

  getTrack(trackId: TrackId): SceneTrack | undefined {
    return this.tracks.get(trackId);
  }

  get layers(): readonly FlowLayer[] {
    if (this.cache?.version !== this.version) {
      this.cache = {
        version: this.version,
        layers: this.buildLayers(this.light),
      };
    }
    return this.cache.layers;
  }

  /** Without the light that comes and goes, for a picture that stays. */
  getLayersAtRest(): FlowLayer[] {
    return this.buildLayers(null);
  }

  // Tracks blend with `screen`, which gives the same light in any order, so
  // lifting a track is a matter of opacity alone.
  private buildLayers(light: SceneLight | null): FlowLayer[] {
    const inLaneOrder = [...this.tracks].sort(
      ([, a], [, b]) => a.lane - b.lane,
    );
    return inLaneOrder.flatMap(([trackId, track]) => {
      const { opacity } = track;
      const lit = {
        ...track,
        opacity: light ? light(trackId, opacity) : opacity,
      };
      return toLayers(lit, this.lines.get(trackId) ?? RESTING_LINES);
    });
  }

  private contentChanged(): void {
    this.contentVersion++;
    this.version++;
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
