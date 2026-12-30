import {
  AXIS_HIGH_MIDI,
  AXIS_LOW_MIDI,
  CH,
  CHANNELS,
  smoothstep,
} from './flowLine';
import { type FlowParams } from './flowParams';
import { type FlowLayer } from './flowRenderer';
import { type StagePalette } from './stagePalette';

type Sound = Pick<FlowLayer, 'line' | 'startTime' | 'gain' | 'kind'>;
type Size = { width: number; height: number };
type Look = Pick<FlowParams, 'excursion' | 'thickness'>;

/** Height of the stage that the look was tuned on. */
const STAGE_HEIGHT = 620;
/** px. Thinner than this, a quiet note would vanish. */
const THINNEST = 0.6;
/** Haze is light behind the ribbons, not one of them. */
const HAZE_LIGHT = 0.35;
const NO_LIGHT = 0.02;

/**
 * A track's light in a strip that holds the whole song, 0 to 1, row by row. It
 * has the proportions of the big picture: height is pitch, thickness is
 * loudness, and unpitched sound is as tall as its spectrum is wide.
 *
 * One column stands for many moments and keeps the brightest of each height, so
 * that a short note is not lost.
 */
export function songLight(
  { line, startTime, gain, kind }: Sound,
  totalTime: number,
  { width, height }: Size,
  { excursion, thickness }: Look,
): Float32Array {
  const light = new Float32Array(width * height);
  const perSemitone = (excursion * height) / (AXIS_HIGH_MIDI - AXIS_LOW_MIDI);
  const middleMidi = (AXIS_HIGH_MIDI + AXIS_LOW_MIDI) / 2;
  const columnAt = (frame: number) =>
    Math.floor(((startTime + frame * line.hop) / totalTime) * width);
  const read = (frame: number, channel: number) =>
    line.data[frame * CHANNELS + channel];
  const loudnessAt = (frame: number) =>
    Math.min(1, read(frame, CH.loudness) * gain);
  const middleAt = (frame: number) =>
    height / 2 - (read(frame, CH.pitch) - middleMidi) * perSemitone;
  const strengthAt = (frame: number) =>
    kind === 0
      ? HAZE_LIGHT * smoothstep(0.3, 0.8, 1 - read(frame, CH.tonalness))
      : smoothstep(0.1, 0.55, read(frame, CH.tonalness));

  const draw = (frame: number, first: number, end: number) => {
    const loudness = loudnessAt(frame);
    const middle = middleAt(frame);
    const half =
      kind === 0
        ? Math.max(1, read(frame, CH.spread) * perSemitone)
        : THINNEST + (thickness / STAGE_HEIGHT) * height * loudness ** 0.85;
    // Lifted, because a line this thin looks darker than it is.
    const peak = strengthAt(frame) * loudness ** 0.35;
    const top = Math.max(0, Math.floor(middle - 2 * half));
    const bottom = Math.min(height - 1, Math.ceil(middle + 2 * half));
    for (let y = top; y <= bottom; y++) {
      const value = peak * Math.exp(-(((y + 0.5 - middle) / half) ** 2));
      for (let x = first; x < end; x++) {
        if (value > light[y * width + x]) light[y * width + x] = value;
      }
    }
  };

  // In a long song dozens of frames share a column, and most of them a height.
  // Drawing only the brightest at each height saves nine tenths of the time.
  const brightest = new Float32Array(height);
  const frameAt = new Int32Array(height);
  for (let i = 0; i < line.count; i++) {
    const first = columnAt(i);
    if (first >= width) break;
    const next = columnAt(i + 1);
    const value = loudnessAt(i) * strengthAt(i);
    if (value >= NO_LIGHT) {
      const row = Math.min(height - 1, Math.max(0, Math.floor(middleAt(i))));
      if (value > brightest[row]) {
        brightest[row] = value;
        frameAt[row] = i;
      }
    }
    if (next === first && i < line.count - 1) continue;
    // On a wide screen, one frame of a short song covers several columns.
    const end = Math.min(width, Math.max(first + 1, next));
    brightest.forEach((v, row) => v > 0 && draw(frameAt[row], first, end));
    brightest.fill(0);
  }
  return light;
}

/**
 * String mode in miniature: every track of the whole song at once. Pauses after
 * each line, because a long song with many tracks takes longer than a frame.
 */
export function* paintOverview(
  context: CanvasRenderingContext2D,
  layers: readonly FlowLayer[],
  totalTime: number,
  look: Look,
  { strip, isPaper }: StagePalette,
): Generator<void> {
  const { width, height } = context.canvas;
  if (totalTime <= 0 || width === 0) return;
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  const stencil = canvas.getContext('2d')!;
  const pixels = stencil.createImageData(width, height);

  for (const layer of layers) {
    const light = songLight(layer, totalTime, { width, height }, look);
    light.forEach((value, i) => (pixels.data[i * 4 + 3] = 255 * value));
    stencil.putImageData(pixels, 0, 0);
    stencil.globalCompositeOperation = 'source-in';
    stencil.fillStyle = `oklch(${strip.lightness} ${strip.chroma} ${layer.hue})`;
    stencil.fillRect(0, 0, width, height);
    stencil.globalCompositeOperation = 'source-over';
    context.globalAlpha = layer.opacity;
    // Light adds up, and ink takes it away, as on the stage.
    context.globalCompositeOperation = isPaper ? 'multiply' : 'screen';
    context.drawImage(canvas, 0, 0);
    yield;
  }
}
