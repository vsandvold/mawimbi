import { type MagnitudeFrame } from '../analysis/AnalysisProcessor';
import {
  createPerceptualAnalyser,
  perceptHopSeconds,
} from '../analysis/percepts';
import {
  buildFlowLine,
  CH,
  CHANNELS,
  type FlowLine,
  projectReference,
  REST_MIDI,
  withCoarser,
} from './flowLine';
import { type PerceptualAnalyser } from '../analysis/perceptualFeatures';

/** Longer than any zoom shows, and long enough for the pitch to settle. */
const WINDOW_FRAMES = 160;
/**
 * What counts as loud while nothing else says so: a voice at about -20 dBFS.
 * Without it, the noise before the first note would look like a shout.
 */
const FIRST_TAKE_LOUDNESS = 3;

type Clock = {
  /** The transport, which the take will be placed by. */
  engineTime: number;
  /** The time on the screen, which trails it by the output's delay. */
  drawnTime: number;
};

/**
 * The ribbon of a take that is still being recorded: a window over its last
 * four seconds that rolls along with it. Its data is written in place, so
 * every frame costs the same however long the take gets.
 */
export class LiveTake {
  /** Changes identity with its content, so a dirty check can see it. */
  line: FlowLine;
  startTime = 0;
  /** Loudness of the project so far. NaN while there is nothing else. */
  projectPeak = Number.NaN;

  private readonly analyser: PerceptualAnalyser;
  private readonly hop: number;
  private readonly data = restingWindow();
  private frameCount = 0;
  private nextFrame = 0;
  private takePeak = 0;
  /** Where the stream began, by the frame that got here fastest. */
  private origin = Infinity;

  constructor(sampleRate: number) {
    this.analyser = createPerceptualAnalyser(sampleRate);
    this.hop = perceptHopSeconds(sampleRate);
    this.line = this.createLine();
  }

  push(frames: readonly MagnitudeFrame[], clock: Clock): void {
    if (frames.length === 0) return;
    for (const { frame, magnitudes } of frames) {
      if (frame !== this.nextFrame) this.startOver();
      this.nextFrame = frame + 1;
      this.analyser.push(magnitudes);
      this.frameCount++;
    }
    this.analyser.keepNewest(WINDOW_FRAMES);
    this.frameCount = Math.min(this.frameCount, WINDOW_FRAMES);
    this.follow(clock);
    this.rebuild();
  }

  // Frames are evenly spaced, but they arrive when the main thread has time
  // for them. The one that waited least tells where they belong.
  private follow({ engineTime, drawnTime }: Clock): void {
    this.origin = Math.min(this.origin, engineTime - this.nextFrame * this.hop);
    const firstFrame = this.nextFrame - WINDOW_FRAMES;
    const outputDelay = engineTime - drawnTime;
    this.startTime = this.origin + firstFrame * this.hop - outputDelay;
  }

  private rebuild(): void {
    const features = this.analyser.finish();
    // The reference of silence is 1 by definition, so it needs a ceiling.
    const loudest = Math.max(...features.loudness);
    const heard = Math.min(loudest, projectReference([features.loudness]));
    this.takePeak = Math.max(this.takePeak, heard);
    const reference = Number.isFinite(this.projectPeak)
      ? this.projectPeak
      : FIRST_TAKE_LOUDNESS;
    const peak = Math.max(this.takePeak, reference);
    const { data } = buildFlowLine(features, peak);
    this.data.set(data, (WINDOW_FRAMES - this.frameCount) * CHANNELS);
    this.line = this.createLine();
  }

  /** After a gap the old frames are no longer next to the new ones. */
  private startOver(): void {
    this.analyser.keepNewest(0);
    this.frameCount = 0;
    this.data.set(restingWindow());
  }

  private createLine(): FlowLine {
    return withCoarser({
      hop: this.hop,
      count: WINDOW_FRAMES,
      data: this.data,
    });
  }
}

function restingWindow(): Float32Array {
  const data = new Float32Array(WINDOW_FRAMES * CHANNELS);
  for (let i = 0; i < WINDOW_FRAMES; i++) {
    data[i * CHANNELS + CH.pitch] = REST_MIDI;
  }
  return data;
}
