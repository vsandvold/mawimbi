import { expect, it } from 'vitest';
import { analyseCQTChunked } from '../CQTAnalyser';
import { createPerceptualAnalyser } from '../percepts';

const SAMPLE_RATE = 44100;
const SECONDS = 20;
const ROUNDS = 7;
/** Spec 010, "Performance budget": extra analysis on top of the CQT. */
const MAX_EXTRA_SHARE = 0.1;

// The fastest of several alternating rounds, because a busy machine only
// ever adds time.
it('listening in on the CQT adds at most a tenth to its time', () => {
  const channels = [harmonicTone()];
  const magnitudes: Float32Array[] = [];
  let cqt = Infinity;
  let percepts = Infinity;
  analyseCQTChunked(
    channels,
    SAMPLE_RATE,
    channels[0].length,
    Infinity,
    undefined,
    (frame) => magnitudes.push(frame.slice()),
  );
  for (let round = 0; round < ROUNDS; round++) {
    cqt = Math.min(
      cqt,
      timed(() =>
        analyseCQTChunked(channels, SAMPLE_RATE, channels[0].length, Infinity),
      ),
    );
    percepts = Math.min(
      percepts,
      timed(() => {
        const analyser = createPerceptualAnalyser(SAMPLE_RATE);
        magnitudes.forEach((frame) => analyser.push(frame));
        analyser.finish();
      }),
    );
  }

  const share = percepts / cqt;
  process.stdout.write(
    `extra analysis: ${(share * 100).toFixed(1)} % of the CQT\n`,
  );
  expect(magnitudes.length).toBe(SECONDS / 0.025);
  expect(share).toBeLessThanOrEqual(MAX_EXTRA_SHARE);
}, 60_000);

function timed(run: () => void): number {
  const start = performance.now();
  run();
  return performance.now() - start;
}

function harmonicTone(): Float32Array {
  return Float32Array.from({ length: SECONDS * SAMPLE_RATE }, (_, i) => {
    const time = i / SAMPLE_RATE;
    return [1, 2, 3, 4, 5].reduce(
      (sum, partial) =>
        sum + (0.2 / partial) * Math.sin(2 * Math.PI * 220 * partial * time),
      0,
    );
  });
}
