import { type TrackId } from '../tracks/types';
import {
  type BuiltLines,
  FlowLineBuilder,
  type SoundChanges,
} from './flowLineBuilder';
import { type TrackLines, type TrackSound } from './trackLines';

type OnLines = (trackId: TrackId, lines: TrackLines) => void;

/**
 * Sends what the tracks sound like to the worker and hands their lines back.
 * Changes made in one task go out together, so loading a project of eight
 * tracks builds each of them once and not eight times.
 */
export class FlowLineClient {
  /** See `BuiltLines`. As of the last lines that arrived. */
  projectPeak = Number.NaN;

  private sounds = new Map<TrackId, TrackSound>();
  private changed = new Map<TrackId, Partial<TrackSound>>();
  private removed = new Set<TrackId>();
  private worker: Worker | null = null;
  private fallback: FlowLineBuilder | null = null;
  private isFlushQueued = false;
  /**
   * Whether the worker has not answered yet. What changes meanwhile waits, so
   * that a finger which drags does not leave a queue of lines behind it.
   */
  private isBuilding = false;

  constructor(private readonly onLines: OnLines) {}

  setSound(trackId: TrackId, sound: TrackSound): void {
    const change = difference(this.sounds.get(trackId), sound);
    this.sounds.set(trackId, sound);
    if (Object.keys(change).length === 0) return;
    this.changed.set(trackId, { ...this.changed.get(trackId), ...change });
    this.queueFlush();
  }

  removeSound(trackId: TrackId): void {
    if (!this.sounds.delete(trackId)) return;
    this.changed.delete(trackId);
    this.removed.add(trackId);
    this.queueFlush();
  }

  /** The client can be used again afterwards; it starts a new worker then. */
  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.isBuilding = false;
    this.fallback = null;
  }

  private queueFlush(): void {
    if (this.isFlushQueued) return;
    this.isFlushQueued = true;
    queueMicrotask(() => {
      this.isFlushQueued = false;
      this.flush();
    });
  }

  private flush(): void {
    if (this.isBuilding) return;
    if (!this.worker && !this.fallback) this.start();
    const changes: SoundChanges = {
      changed: [...this.changed],
      removed: [...this.removed],
    };
    this.changed.clear();
    this.removed.clear();
    if (this.worker) {
      this.isBuilding = true;
      this.worker.postMessage(changes);
    } else if (this.fallback) {
      this.deliver(this.fallback.apply(changes));
    }
  }

  /** A new builder knows nothing yet, so it is told about every track. */
  private start(): void {
    this.changed = new Map(this.sounds);
    this.removed.clear();
    if (typeof Worker === 'undefined') {
      this.fallback = new FlowLineBuilder();
      return;
    }
    this.worker = new Worker(
      new URL('./flowLines.worker.ts', import.meta.url),
      {
        type: 'module',
      },
    );
    this.worker.onmessage = (event: MessageEvent<BuiltLines>) => {
      this.isBuilding = false;
      this.deliver(event.data);
      if (this.changed.size > 0 || this.removed.size > 0) this.flush();
    };
    this.worker.onerror = (event) => {
      console.error('[string-mode] Line worker failed:', event.message);
      this.dispose();
      this.fallback = new FlowLineBuilder();
      this.changed = new Map(this.sounds);
      this.flush();
    };
  }

  private deliver({ lines: built, projectPeak }: BuiltLines): void {
    this.projectPeak = projectPeak;
    for (const [trackId, lines] of built) {
      // The track can be gone by the time its lines arrive.
      if (this.sounds.has(trackId)) this.onLines(trackId, lines);
    }
  }
}

/** The properties that are new. References are enough: none is edited. */
function difference(
  before: TrackSound | undefined,
  after: TrackSound,
): Partial<TrackSound> {
  if (!before) return after;
  const change: Partial<TrackSound> = {};
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of keys as Set<keyof TrackSound>) {
    if (before[key] !== after[key]) {
      Object.assign(change, { [key]: after[key] });
    }
  }
  return change;
}
