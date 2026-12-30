import { type FlowParams } from './flowParams';
import {
  type Backdrop,
  createFlowRenderer,
  type FlowLayer,
  type FlowSelection,
} from './flowRenderer';
import { type FlowScene } from './FlowScene';
import { frameStats, LATE_FRAME_MS } from './frameStats';

const MAX_SCALE = 2;
const MIN_SCALE = 1;
const SCALE_STEP = 0.5;
/** Late frames in excess of punctual ones before the resolution drops. */
const PATIENCE = 90;

type Renderer = NonNullable<ReturnType<typeof createFlowRenderer>>;

type FlowStageOptions = {
  scene: FlowScene;
  getTime: () => number;
  getParams: () => FlowParams;
  isPlaying: () => boolean;
  /** Runs after every picture, with the time and the parameters it shows. */
  onDrawn?: (time: number, params: FlowParams) => void;
};

export type StageState = {
  draws: number;
  time: number;
  params: FlowParams | null;
  layers: readonly FlowLayer[];
  beats: readonly number[];
  selection: FlowSelection | null;
  backdrop: Backdrop | null;
  scale: number;
};

/**
 * The canvas and what is on it. Draws one picture when `draw` is called and
 * something changed since the last one. Knows nothing about React, and reads
 * no layout: its size is told to it.
 */
export class FlowStage {
  /** Null while the browser has taken the graphics context away. */
  private renderer: Renderer | null;
  private view = { width: 0, height: 0, scale: 0 };
  private drawn: readonly FlowLayer[] | null = null;
  private last = { time: Number.NaN, version: -1 };
  private lastParams: FlowParams | null = null;
  private isStale = true;
  private lastFrameAt = 0;
  private lateness = 0;
  private draws = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly options: FlowStageOptions,
  ) {
    this.renderer = this.createRenderer();
    this.view.scale = Math.min(MAX_SCALE, window.devicePixelRatio || 1);
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleRestored);
  }

  get isUsable(): boolean {
    return this.renderer !== null;
  }

  /** What is on the screen, for the e2e bridge (`global.d.ts`). */
  get state(): StageState {
    return {
      draws: this.draws,
      time: this.last.time,
      params: this.lastParams,
      layers: this.drawn ?? [],
      beats: this.options.scene.beats,
      selection: this.options.scene.selection,
      backdrop: this.options.scene.backdrop,
      scale: this.view.scale,
    };
  }

  resize(width: number, height: number): void {
    if (width === this.view.width && height === this.view.height) return;
    this.view.width = width;
    this.view.height = height;
    this.isStale = true;
  }

  /**
   * Whether there is anything new to show. Runs every frame, so it neither
   * allocates nor reads the DOM.
   */
  private isDirty(): boolean {
    if (!this.canDraw()) return false;
    const { scene, getTime, getParams } = this.options;
    return (
      this.isStale ||
      scene.version !== this.last.version ||
      getTime() !== this.last.time ||
      getParams() !== this.lastParams
    );
  }

  draw(): void {
    if (!this.renderer || !this.isDirty()) return;
    const startedAt = performance.now();
    const time = this.options.getTime();
    const params = this.options.getParams();
    this.syncLayers(this.renderer);
    const { beats, selection, backdrop, palette } = this.options.scene;
    this.renderer.render(
      time,
      params,
      this.view,
      beats,
      selection,
      backdrop,
      palette,
    );
    this.last.time = time;
    this.lastParams = params;
    this.isStale = false;
    this.draws++;
    this.options.onDrawn?.(time, params);
    this.keepUp(startedAt);
  }

  dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener(
      'webglcontextrestored',
      this.handleRestored,
    );
    this.renderer?.dispose();
    this.renderer = null;
  }

  private canDraw(): boolean {
    return (
      this.renderer !== null && this.view.width > 0 && this.view.height > 0
    );
  }

  // A line that changed keeps its place in the texture, so only its pages are
  // sent again. Another number of lines needs another texture.
  private syncLayers(renderer: Renderer): void {
    const { scene } = this.options;
    if (scene.version === this.last.version) return;
    const { layers } = scene;
    const drawn = this.drawn;
    if (drawn?.length !== layers.length) {
      renderer.setLayers(layers);
    } else {
      renderer.updateLayers(layers);
      layers.forEach(({ line }, i) => {
        if (line !== drawn[i].line) renderer.refresh(i);
      });
    }
    this.drawn = layers;
    this.last.version = scene.version;
  }

  // On a device that cannot keep up, a softer picture beats a stuttering one.
  private keepUp(startedAt: number): void {
    const gap = startedAt - this.lastFrameAt;
    this.lastFrameAt = startedAt;
    if (!this.options.isPlaying()) return;
    frameStats.add(gap, performance.now() - startedAt, this.view.scale);
    this.lateness = Math.max(0, this.lateness + (gap > LATE_FRAME_MS ? 1 : -1));
    if (this.lateness < PATIENCE) return;
    this.lateness = 0;
    const scale = Math.max(MIN_SCALE, this.view.scale - SCALE_STEP);
    if (scale === this.view.scale) return;
    this.view.scale = scale;
    this.isStale = true;
    console.log(`[string-mode] Frames run late, resolution down to ${scale}x`);
  }

  private createRenderer(): Renderer | null {
    try {
      return createFlowRenderer(this.canvas, {
        // The e2e tests read the canvas after the frame that drew it.
        preserveDrawingBuffer: import.meta.env.DEV,
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      console.error(`[string-mode] Renderer failed: ${detail}`);
      return null;
    }
  }

  private handleContextLost = (event: Event): void => {
    event.preventDefault(); // asks the browser to give the context back
    this.renderer = null;
  };

  private handleRestored = (): void => {
    this.renderer = this.createRenderer();
    this.drawn = null;
    this.last.version = -1;
    this.isStale = true;
  };
}
