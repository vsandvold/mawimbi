// Keeps the lines of every track up to date with what the tracks sound like.
// Runs in `flowLines.worker.ts`, because one ribbon of a ten-minute song takes
// longer than a frame (spec 010, performance budget). Without a worker the
// same class runs on the main thread.

import { type TrackId } from '../tracks/types';
import { projectReference } from './flowLine';
import {
  buildTrackLines,
  type TrackLines,
  type TrackSound,
} from './trackLines';

/** Only what changed is sent, so features cross to the worker once. */
export type SoundChanges = {
  changed: [TrackId, Partial<TrackSound>][];
  removed: TrackId[];
  echoTime: number;
};

export type BuiltLines = {
  lines: [TrackId, TrackLines][];
  /** The loudest moment they were drawn against. NaN without any sound. */
  projectPeak: number;
};

export class FlowLineBuilder {
  private sounds = new Map<TrackId, Partial<TrackSound>>();
  private echoTime = Number.NaN;
  private projectPeak = Number.NaN;

  /** Lines of every track that needs new ones. */
  apply({ changed, removed, echoTime }: SoundChanges): BuiltLines {
    for (const trackId of removed) this.sounds.delete(trackId);
    for (const [trackId, change] of changed) {
      this.sounds.set(trackId, { ...this.sounds.get(trackId), ...change });
    }

    // Loudness is drawn against the loudest moment of the project, so one new
    // track can change how all the others look.
    const projectPeak = this.measureProjectPeak();
    const all =
      !Object.is(projectPeak, this.projectPeak) || echoTime !== this.echoTime;
    this.projectPeak = projectPeak;
    this.echoTime = echoTime;

    const stale = all
      ? [...this.sounds.keys()]
      : changed.map(([trackId]) => trackId);
    const lines = stale.flatMap((trackId): BuiltLines['lines'] => {
      const sound = this.sounds.get(trackId);
      if (!sound || !hasFeatures(sound)) return [];
      return [[trackId, buildTrackLines(sound, projectPeak, echoTime)]];
    });
    return { lines, projectPeak };
  }

  private measureProjectPeak(): number {
    const loudness = [...this.sounds.values()]
      .filter(hasFeatures)
      .map((sound) => sound.features.loudness);
    return loudness.length > 0 ? projectReference(loudness) : Number.NaN;
  }
}

function hasFeatures(sound: Partial<TrackSound>): sound is TrackSound {
  return sound.features !== undefined && sound.notes !== undefined;
}
