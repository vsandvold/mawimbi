import { CH, CHANNELS } from './flowLine';
import { type FlowLayer } from './flowRenderer';

type Sound = Pick<FlowLayer, 'line' | 'startTime' | 'gain'>;

/**
 * The loudest moment within each of `columns` equal parts of the song, 0 to 1.
 * The loudest and not the average, so that a short entry is not lost.
 */
export function loudnessOverview(
  { line, startTime, gain }: Sound,
  totalTime: number,
  columns: number,
): Float32Array {
  const peaks = new Float32Array(columns);
  const columnAt = (frame: number) =>
    Math.floor(((startTime + frame * line.hop) / totalTime) * columns);
  for (let i = 0; i < line.count; i++) {
    const loudness = line.data[i * CHANNELS + CH.loudness] * gain;
    // On a wide screen, one frame of a short song covers several columns.
    const first = columnAt(i);
    const end = Math.min(columns, Math.max(first + 1, columnAt(i + 1)));
    for (let column = first; column < end; column++) {
      if (loudness > peaks[column]) peaks[column] = Math.min(1, loudness);
    }
  }
  return peaks;
}

/** One row for each track, in the order of the lanes, and in its colour. */
export function drawOverview(
  context: CanvasRenderingContext2D,
  layers: readonly FlowLayer[],
  totalTime: number,
): void {
  const { width, height } = context.canvas;
  context.clearRect(0, 0, width, height);
  if (totalTime <= 0) return;
  for (const [lane, layer] of mainLayers(layers)) {
    const row = height / layer.laneCount;
    const middle = (lane + 0.5) * row;
    const peaks = loudnessOverview(layer, totalTime, width);
    context.fillStyle = `oklch(0.78 0.15 ${layer.hue})`;
    context.globalAlpha = layer.opacity;
    peaks.forEach((loudness, x) => {
      if (loudness < 0.02) return;
      const tall = Math.max(1, 0.86 * row * Math.sqrt(loudness));
      context.fillRect(x, middle - tall / 2, 1, tall);
    });
  }
  context.globalAlpha = 1;
}

/** A track's echoes and lower notes repeat its loudness, with less gain. */
function mainLayers(layers: readonly FlowLayer[]): Map<number, FlowLayer> {
  const byLane = new Map<number, FlowLayer>();
  for (const layer of layers) {
    const known = byLane.get(layer.lane);
    if (!known || layer.gain >= known.gain) byLane.set(layer.lane, layer);
  }
  return byLane;
}
